import { createNotificationHandler } from "./handler.ts";
import type {
  NotificationRecord,
  PushMessage,
  PushNotificationService,
  TokenRepository,
} from "./types.ts";
import { buildRoutingData, chunkArray, deduplicateTokens } from "./utils.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEquals<T>(actual: T, expected: T, message: string): void {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    throw new Error(
      `Assertion failed: ${message}\n  expected: ${expectedJson}\n  actual:   ${actualJson}`,
    );
  }
}

const SAMPLE_SECRET = "test-webhook-secret";

const SAMPLE_NOTIFICATION: NotificationRecord = {
  id: "notif-1",
  profile_id: "user-123",
  title: "New Comment",
  content: "Someone commented on your case",
  notification_type: "comment",
  project_id: "proj-456",
  actor_id: "actor-789",
  created_at: "2026-12-30T10:00:00Z",
};

function createFakeRepo(
  tokens: string[] = ["tok-1", "tok-2"],
): TokenRepository & { deleted: string[] } {
  const deleted: string[] = [];
  return {
    deleted,
    getTokensForProfile: () => Promise.resolve(tokens),
    deleteTokens: (items: string[]) => {
      deleted.push(...items);
      return Promise.resolve();
    },
  };
}

function createFakePushService(
  invalidTokens: string[] = [],
): PushNotificationService & { sentTokens: string[]; messages: PushMessage[] } {
  const sentTokens: string[] = [];
  const messages: PushMessage[] = [];
  return {
    sentTokens,
    messages,
    sendToTokens: (tokens: string[], message: PushMessage) => {
      sentTokens.push(...tokens);
      messages.push(message);
      return Promise.resolve({
        delivered: tokens.length - invalidTokens.length,
        failed: invalidTokens.length,
        invalidTokens,
      });
    },
  };
}

function makeRequest(
  body: unknown,
  authHeader: string | null = `Bearer ${SAMPLE_SECRET}`,
  method = "POST",
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authHeader !== null) {
    headers.set("Authorization", authHeader);
  }
  return new Request("http://localhost/case_push_notifications", {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
}

Deno.test("returns 200 ok for OPTIONS preflight", async () => {
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: createFakeRepo(),
    pushService: createFakePushService(),
  });
  const res = await handler(
    new Request("http://localhost", { method: "OPTIONS" }),
  );
  assertEquals(res.status, 200, "OPTIONS status");
});

Deno.test("returns 405 for non-POST requests", async () => {
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: createFakeRepo(),
    pushService: createFakePushService(),
  });
  const res = await handler(
    makeRequest(null, `Bearer ${SAMPLE_SECRET}`, "GET"),
  );
  assertEquals(res.status, 405, "GET status");
  assertEquals(res.headers.get("Allow"), "POST, OPTIONS", "Allow header");
});

Deno.test("fails closed with 500 when WEBHOOK_SECRET is missing", async () => {
  const handler = createNotificationHandler({
    webhookSecret: undefined,
    tokenRepository: createFakeRepo(),
    pushService: createFakePushService(),
  });
  const res = await handler(makeRequest({}, "Bearer undefined"));
  assertEquals(res.status, 500, "missing secret status");
});

Deno.test("returns 401 for missing or invalid Authorization header", async () => {
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: createFakeRepo(),
    pushService: createFakePushService(),
  });

  const missing = await handler(makeRequest({}, null));
  assertEquals(missing.status, 401, "missing auth status");

  const wrong = await handler(makeRequest({}, "Bearer wrong-secret"));
  assertEquals(wrong.status, 401, "wrong auth status");
});

Deno.test("returns 400 for malformed JSON payload", async () => {
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: createFakeRepo(),
    pushService: createFakePushService(),
  });
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { Authorization: `Bearer ${SAMPLE_SECRET}` },
    body: "{not-json",
  });
  const res = await handler(req);
  assertEquals(res.status, 400, "malformed JSON status");
});

Deno.test("ignores non-INSERT webhook events", async () => {
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: createFakeRepo(),
    pushService: createFakePushService(),
  });
  const res = await handler(
    makeRequest({ type: "UPDATE", record: SAMPLE_NOTIFICATION }),
  );
  assertEquals(res.status, 200, "ignored status");
  const json = await res.json();
  assert(
    String(json.message).startsWith("Ignored:"),
    "expected Ignored message",
  );
});

Deno.test("deduplicates tokens, sends notification, and cleans up invalid tokens", async () => {
  const repo = createFakeRepo(["tok-1", "tok-1", "tok-2", ""]);
  const push = createFakePushService(["tok-2"]);
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: repo,
    pushService: push,
  });

  const res = await handler(
    makeRequest({ type: "INSERT", record: SAMPLE_NOTIFICATION }),
  );
  assertEquals(res.status, 200, "success status");
  const json = await res.json();
  assertEquals(
    json,
    { success: true, delivered: 1, failed: 1, cleaned_up: 1 },
    "response body",
  );
  assertEquals(push.sentTokens, ["tok-1", "tok-2"], "deduplicated tokens sent");
  assertEquals(repo.deleted, ["tok-2"], "invalid tokens deleted");
  assertEquals(
    push.messages[0].data,
    {
      notification_type: "comment",
      project_id: "proj-456",
      actor_id: "actor-789",
    },
    "routing data",
  );
});

Deno.test("returns 500 without leaking details when pushService is missing", async () => {
  const handler = createNotificationHandler({
    webhookSecret: SAMPLE_SECRET,
    tokenRepository: createFakeRepo(),
    pushService: null,
  });
  const res = await handler(
    makeRequest({ type: "INSERT", record: SAMPLE_NOTIFICATION }),
  );
  assertEquals(res.status, 500, "unavailable push service status");
});

Deno.test("utils: chunkArray, deduplicateTokens, and buildRoutingData", () => {
  assertEquals(chunkArray([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]], "chunks");
  assertEquals(
    deduplicateTokens(["a", "", "b", "a", null]),
    ["a", "b"],
    "dedup",
  );
  assertEquals(
    buildRoutingData({
      id: "1",
      profile_id: "u1",
      title: "Hi",
      content: "Body",
      created_at: "",
    }),
    { notification_type: "default" },
    "default routing data",
  );
});

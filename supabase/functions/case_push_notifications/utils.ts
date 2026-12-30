import type { NotificationRecord, PushMessage } from "./types.ts";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    status,
  });
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) {
    throw new RangeError("Chunk size must be a positive integer.");
  }

  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function deduplicateTokens(tokens: unknown[]): string[] {
  return [
    ...new Set(
      tokens.filter(
        (token): token is string =>
          typeof token === "string" && token.length > 0,
      ),
    ),
  ];
}

export function buildRoutingData(
  notification: NotificationRecord,
): Record<string, string> {
  const routingData: Record<string, string> = {
    notification_type: String(notification.notification_type || "default"),
  };
  if (notification.project_id) {
    routingData.project_id = String(notification.project_id);
  }
  if (notification.actor_id) {
    routingData.actor_id = String(notification.actor_id);
  }
  return routingData;
}

export function buildPushMessage(
  notification: NotificationRecord,
): PushMessage {
  return {
    notificationId: notification.id,
    title: notification.title ? String(notification.title) : "",
    body: notification.content ? String(notification.content) : "",
    data: buildRoutingData(notification),
  };
}

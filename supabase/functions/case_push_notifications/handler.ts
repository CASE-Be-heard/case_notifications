import { verifyWebhookAuthorization } from "./auth.ts";
import type {
  HandlerDependencies,
  NotificationRecord,
  WebhookPayload,
} from "./types.ts";
import {
  buildPushMessage,
  corsHeaders,
  deduplicateTokens,
  jsonResponse,
} from "./utils.ts";

function isValidInsertNotification(
  payload: Partial<WebhookPayload>,
): payload is WebhookPayload & { record: NotificationRecord } {
  return (
    payload.type === "INSERT" &&
    Boolean(payload.record) &&
    typeof payload.record?.profile_id === "string" &&
    payload.record.profile_id.trim().length > 0
  );
}

/**
 * Builds the HTTP request handler with injected dependencies so business logic
 * and error paths can be unit tested without Postgres or Firebase.
 */
export function createNotificationHandler(deps: HandlerDependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    if (req.method !== "POST") {
      return jsonResponse(
        { error: "Method not allowed" },
        405,
        { Allow: "POST, OPTIONS" },
      );
    }

    try {
      if (!deps.webhookSecret) {
        console.error(
          "FATAL: WEBHOOK_SECRET environment variable is missing.",
        );
        return jsonResponse({ error: "Server misconfigured" }, 500);
      }

      const isAuthorized = await verifyWebhookAuthorization(
        req.headers.get("Authorization"),
        deps.webhookSecret,
      );

      if (!isAuthorized) {
        console.warn(
          "Unauthorized execution attempt. Invalid or missing Authorization header.",
        );
        return jsonResponse({ error: "Unauthorized" }, 401);
      }

      let rawPayload: unknown;
      try {
        rawPayload = await req.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON payload" }, 400);
      }

      if (!rawPayload || typeof rawPayload !== "object") {
        return jsonResponse({ error: "Invalid webhook payload" }, 400);
      }

      const webhookPayload = rawPayload as Partial<WebhookPayload>;
      if (!isValidInsertNotification(webhookPayload)) {
        return jsonResponse({
          message: "Ignored: Not a valid INSERT event or missing profile_id.",
        });
      }

      if (!deps.pushService) {
        return jsonResponse(
          { error: "Push notification service unavailable" },
          500,
        );
      }

      if (!deps.tokenRepository) {
        return jsonResponse({ error: "Database service unavailable" }, 500);
      }

      const notification = webhookPayload.record;
      const rawTokens = await deps.tokenRepository.getTokensForProfile(
        notification.profile_id,
      );
      const uniqueTokens = deduplicateTokens(rawTokens);

      if (uniqueTokens.length === 0) {
        return jsonResponse({
          message: "Success: No active FCM tokens found for this user.",
        });
      }

      const message = buildPushMessage(notification);
      const result = await deps.pushService.sendToTokens(uniqueTokens, message);

      let cleanedUpTokens = 0;
      if (result.invalidTokens.length > 0) {
        try {
          await deps.tokenRepository.deleteTokens(result.invalidTokens);
          cleanedUpTokens = result.invalidTokens.length;
          console.log(
            `Database Hygiene: Cleaned up ${cleanedUpTokens} expired/invalid tokens.`,
          );
        } catch (deleteError) {
          console.error("Failed to clean up dead tokens:", deleteError);
        }
      }

      return jsonResponse({
        success: true,
        delivered: result.delivered,
        failed: result.failed,
        cleaned_up: cleanedUpTokens,
      });
    } catch (error) {
      console.error("FCM Edge Function Error:", error);
      return jsonResponse({ error: "Internal server error" }, 500);
    }
  };
}

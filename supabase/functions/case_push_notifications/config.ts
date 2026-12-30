import type { AppConfig } from "./types.ts";

export const FCM_MULTICAST_BATCH_SIZE = 500;
export const DEFAULT_WEB_APP_UPDATES_URL =
  "https://app.casebeheard.com/updates";

export const INVALID_TOKEN_ERROR_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

export function loadConfig(): AppConfig {
  return {
    webhookSecret: Deno.env.get("WEBHOOK_SECRET"),
    databaseUrl: Deno.env.get("DATABASE_URL"),
    firebaseServiceAccount: Deno.env.get("FIREBASE_SERVICE_ACCOUNT"),
    webAppUpdatesUrl: Deno.env.get("WEB_APP_UPDATES_URL")?.trim() ||
      DEFAULT_WEB_APP_UPDATES_URL,
  };
}

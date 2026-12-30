import admin from "firebase-admin";
import {
  FCM_MULTICAST_BATCH_SIZE,
  INVALID_TOKEN_ERROR_CODES,
} from "./config.ts";
import type {
  PushDeliveryResult,
  PushMessage,
  PushNotificationService,
} from "./types.ts";
import { chunkArray } from "./utils.ts";

/**
 * Safely initializes the Firebase Admin singleton and returns a push service
 * that batches multicast sends within FCM's 500-token limit.
 */
export function createFcmService(
  serviceAccountEnv: string | undefined,
  webAppUpdatesUrl: string,
): PushNotificationService | null {
  if (!serviceAccountEnv) {
    console.error(
      "FATAL: FIREBASE_SERVICE_ACCOUNT environment variable is missing.",
    );
    return null;
  }

  if (!admin.apps.length) {
    try {
      const serviceAccount = JSON.parse(serviceAccountEnv);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      console.log("Firebase Admin SDK initialized successfully.");
    } catch (error) {
      console.error(
        "FATAL: Failed to parse Firebase service account JSON:",
        error,
      );
      return null;
    }
  }

  return {
    async sendToTokens(
      tokens: string[],
      message: PushMessage,
    ): Promise<PushDeliveryResult> {
      const tokenBatches = chunkArray(tokens, FCM_MULTICAST_BATCH_SIZE);
      let delivered = 0;
      let failed = 0;
      const invalidTokens: string[] = [];

      for (const batch of tokenBatches) {
        const fcmResponse = await admin.messaging().sendEachForMulticast({
          tokens: batch,
          notification: {
            title: message.title,
            body: message.body,
          },
          data: message.data,
          webpush: {
            fcmOptions: {
              link: webAppUpdatesUrl,
            },
          },
        });

        delivered += fcmResponse.successCount;
        failed += fcmResponse.failureCount;

        if (fcmResponse.failureCount > 0) {
          fcmResponse.responses.forEach((resp, idx) => {
            if (resp.success) return;
            const code = resp.error?.code;
            if (code && INVALID_TOKEN_ERROR_CODES.has(code)) {
              invalidTokens.push(batch[idx]);
            } else {
              console.warn(
                `FCM delivery failure for notification ${message.notificationId}: ${
                  code ?? "unknown"
                } - ${resp.error?.message ?? "No message"}`,
              );
            }
          });
        }
      }

      return { delivered, failed, invalidTokens };
    },
  };
}

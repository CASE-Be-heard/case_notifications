import { loadConfig } from "./config.ts";
import { createTokenRepository } from "./db.ts";
import { createFcmService } from "./fcm.ts";
import { createNotificationHandler } from "./handler.ts";

const config = loadConfig();

const handler = createNotificationHandler({
  webhookSecret: config.webhookSecret,
  tokenRepository: createTokenRepository(config.databaseUrl),
  pushService: createFcmService(
    config.firebaseServiceAccount,
    config.webAppUpdatesUrl,
  ),
});

Deno.serve(handler);

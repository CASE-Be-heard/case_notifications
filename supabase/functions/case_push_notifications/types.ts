/**
 * Shared domain and transport types for the case_push_notifications function.
 */

export interface WebhookPayload {
  type: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  record: NotificationRecord;
  schema: string;
  old_record: null | NotificationRecord;
}

export interface NotificationRecord {
  id: string;
  profile_id: string;
  title: string;
  content: string;
  notification_type?: string;
  project_id?: string;
  actor_id?: string;
  created_at: string;
}

export interface PushMessage {
  notificationId: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushDeliveryResult {
  delivered: number;
  failed: number;
  invalidTokens: string[];
}

export interface TokenRepository {
  getTokensForProfile(profileId: string): Promise<string[]>;
  deleteTokens(tokens: string[]): Promise<void>;
}

export interface PushNotificationService {
  sendToTokens(
    tokens: string[],
    message: PushMessage,
  ): Promise<PushDeliveryResult>;
}

export interface AppConfig {
  webhookSecret: string | undefined;
  databaseUrl: string | undefined;
  firebaseServiceAccount: string | undefined;
  webAppUpdatesUrl: string;
}

export interface HandlerDependencies {
  webhookSecret: string | undefined;
  tokenRepository: TokenRepository | null;
  pushService: PushNotificationService | null;
}

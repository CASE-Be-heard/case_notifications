import postgres from "postgres";
import type { TokenRepository } from "./types.ts";

/**
 * Creates a Postgres-backed token repository configured for Supavisor (port 6543)
 * in a serverless runtime.
 */
export function createTokenRepository(
  databaseUrl: string | undefined,
): TokenRepository | null {
  if (!databaseUrl) {
    console.error("FATAL: DATABASE_URL environment variable is missing.");
    return null;
  }

  const sql = postgres(databaseUrl, {
    prepare: false,
    ssl: "require",
    max: 5,
    idle_timeout: 10,
    connect_timeout: 10,
  });

  return {
    async getTokensForProfile(profileId: string): Promise<string[]> {
      const rows = await sql<{ token: string }[]>`
        SELECT token
        FROM fcm_tokens
        WHERE profile_id = ${profileId}
      `;
      return rows.map((row) => row.token);
    },

    async deleteTokens(tokens: string[]): Promise<void> {
      if (tokens.length === 0) return;
      await sql`DELETE FROM fcm_tokens WHERE token = ANY(${tokens})`;
    },
  };
}

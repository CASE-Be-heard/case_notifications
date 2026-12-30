# CASE Notifications

Supabase Edge Function (`case_push_notifications`) that sends Firebase Cloud Messaging (FCM) push notifications for the CASE platform when triggered by a Supabase Database Webhook.

## Required Environment Variables

Configure these in `supabase/.env.test` and `supabase/.env.prod` (gitignored):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string (Supavisor transaction pooler, port `6543`) |
| `FIREBASE_SERVICE_ACCOUNT` | Yes | Single-line JSON string of the Firebase Admin service account key |
| `WEBHOOK_SECRET` | Yes | Shared secret sent by the webhook as `Authorization: Bearer <secret>` |
| `WEB_APP_UPDATES_URL` | No | Target link for web push clicks (defaults to `https://app.casebeheard.com/updates`) |

To set the Firebase service account secret manually from PowerShell:

```powershell
supabase secrets set FIREBASE_SERVICE_ACCOUNT="$(Get-Content -Raw .\supabase\<your-firebase-adminsdk>.json)"
```

## Project Structure

```text
supabase/functions/
├── deno.json                         # Import map & Deno tasks
└── case_push_notifications/
    ├── index.ts                      # Thin entrypoint wiring dependencies into Deno.serve
    ├── handler.ts                    # Pure HTTP/webhook orchestration (dependency-injected)
    ├── auth.ts                       # Constant-time Bearer token verification
    ├── config.ts                     # Environment variable loading & FCM constants
    ├── db.ts                         # Postgres/Supavisor token repository
    ├── fcm.ts                        # Firebase Admin init & batched multicast sender
    ├── types.ts                      # Shared domain & service interfaces
    ├── utils.ts                      # Pure response, chunking, dedup, and payload helpers
    └── handler_test.ts               # Unit tests for handler & pure utilities
```

## Development Checks

From `supabase/functions/`:

```powershell
deno task fmt
deno task lint
deno task test
deno task check
```

## Deployment

Run the interactive deployment script from PowerShell:

```powershell
.\deploy.ps1
```

This syncs the selected environment's `.env` file to Supabase secrets and deploys `case_push_notifications` with `--no-verify-jwt`.


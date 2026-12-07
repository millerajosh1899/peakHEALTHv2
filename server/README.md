# peakHEALTH home server

The backend the PWA talks to: a REST API on **8080**, a read-only coach MCP
server on **8081**, Postgres auto-migrations on boot, and an admin CLI. It
implements `docs/v3/API_CONTRACT.md` exactly; the app is already written against
that contract.

```
server/
  src/server.ts      entry point (migrations, REST + MCP)
  src/migrate.ts     idempotent schema + role grants
  src/schema.ts      the 13 synced tables, matching src/lib/db-types.ts
  src/routes/        auth, sync, avatar, coach/internal handlers
  src/mcp.ts         Streamable HTTP JSON-RPC for n8n
  src/tools.ts       the six read-only coach tools
  src/cli.ts         user:create / user:list
```

## Environment

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL_ADMIN` | yes | — | migrations and CLI; the role that owns the tables |
| `DATABASE_URL_API` | no | admin URL | normal REST queries (`ph_api`) |
| `DATABASE_URL_COACH` | no | API URL | read-only coach queries (`ph_coach_ro`) |
| `N8N_COACH_WEBHOOK_URL` | no | — | coach workflow; without it `POST /api/v1/coach` answers `503 coach_unavailable` |
| `N8N_WEBHOOK_SECRET` | no | — | sent to n8n as `X-Webhook-Secret` |
| `MCP_BEARER_TOKEN` | no | — | required on `POST /mcp`; unset means every MCP call is refused |
| `INTERNAL_SECRET` | no | — | `X-Internal-Secret` (or Bearer) for `/internal/*` |
| `CORS_ORIGINS` | no | `http://localhost:3000` | comma-separated **exact** origins |
| `AVATAR_DIR` | no | `/data/avatars` | where avatars are written |
| `COACH_DAILY_LIMIT` | no | `30` | questions per user per local day |
| `APP_TIMEZONE` | no | `America/New_York` | the coach's `today` and the daily limit boundary |
| `PORT` / `MCP_PORT` | no | `8080` / `8081` | listen ports |

## Run it locally

```bash
npm --prefix server install
DATABASE_URL_ADMIN=postgres://postgres:postgres@127.0.0.1:5432/peakhealth \
  npm --prefix server run build
DATABASE_URL_ADMIN=... npm --prefix server start
```

Migrations run at boot and retry every 15 s until Postgres answers, so the API
can start before the database is ready. `/healthz` reports `db:false` until then.

## Docker

The image is built from the **repository root** (compose uses
`context: ./app`, `dockerfile: server/Dockerfile`):

```bash
docker compose build api
```

Mount a volume at `/data` so avatars survive a container rebuild. The image runs
as root on purpose, which keeps a mounted `/data` writable on a home server.

## Admin CLI

```bash
node server/dist/cli.js user:create josh --display "Josh"
node server/dist/cli.js user:list
```

`user:create` prompts twice for a password with echo disabled (minimum 8
characters), stores a scrypt hash and inserts the user's first `profiles` row.
There is no sign-up endpoint: accounts only exist because this CLI made them.

## Coach webhook

`POST /api/v1/coach` forwards this to n8n:

```json
{
  "sessionToken": "…", "userId": "…", "displayName": "Josh",
  "today": "2026-12-06", "weightUnit": "lbs",
  "question": "How is my bench trending?",
  "history": [{ "role": "user", "text": "…" }],
  "kind": "question"
}
```

The reply may be `{"answer": "…"}`, `[{"answer": "…"}]`, `{"text": "…"}` or
`{"output": "…"}`; markdown is stripped before it is stored and returned.

`POST /internal/daily-summary/run` (header `X-Internal-Secret`) generates the
morning check-in through the same webhook, once per user per day, and skips users
who already have one today.

## MCP (port 8081)

`POST /mcp` with `Authorization: Bearer $MCP_BEARER_TOKEN` speaks JSON-RPC 2.0
Streamable HTTP, which is what n8n's MCP Client Tool uses
(`http://api:8081/mcp` inside compose).

Tools, each requiring `session_token`: `get_athlete_context`,
`get_recent_workouts`, `get_exercise_history`, `get_personal_records`,
`get_body_weights`, `get_splits`. Every query runs as `ph_coach_ro`, filtered to
the session's user and to `deleted_at IS NULL`.

## Checking it

```bash
npm --prefix server test        # unit tests (no database needed)
npm --prefix server run build
curl -s localhost:8080/healthz  # {"ok":true,"db":true,"version":"1.0.0"}
```

Migrations create `ph_api` and `ph_coach_ro` if they do not exist and grant what
each needs (the coach role also gets `SELECT` on `sessions`, which is how it
resolves `session_token`). If the admin connection cannot create roles, the
grants are skipped with a warning and the server still starts.

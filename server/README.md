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
  src/tools.ts       the read-only coach + planner tools
  src/routes/planner.ts  the six planner endpoints + debug endpoint
  src/ai/aiLock.ts   one shared AI request per user (Coach or Planner)
  src/planner/       planning engine, tag map, validator, n8n call, fixtures
  src/cli.ts         user:create / user:list / planner:untagged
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
| `PLANNER_ENABLED` | no | `false` | master switch for every planner route; false answers `403 planner_disabled` |
| `PLANNER_AI_ENABLED` | no | `false` | false = always engine plans, never call n8n, never take the AI lock |
| `N8N_PLANNER_WEBHOOK_URL` | no | — | planner workflow URL; missing while AI is on means engine fallback |
| `PLANNER_DAILY_LIMIT` | no | `5` | saved plans per user per local day; 409 does not count |
| `PLANNER_AI_TIMEOUT_MS` | no | `45000` | abort the planner n8n call after this |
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

There is no morning check-in endpoint any more (`POST /internal/daily-summary/run`
was removed); old `daily` rows are kept and the app ignores them.

## Planner endpoints

All need a normal bearer token and are gated by `PLANNER_ENABLED`.

| Route | Purpose |
|---|---|
| `POST /api/v1/coach/plan` | build a plan (`source: ai` or `engine`), save it as `draft` |
| `POST /api/v1/coach/plan/load` | swap numbers for `{ exercise_ids }` |
| `GET /api/v1/coach/ai-status` | shared AI lock state for the signed-in user |
| `GET /api/v1/coach/plans?limit=10` | recent plans, newest first |
| `GET /api/v1/coach/plans/:id` | one stored plan (own rows only) |
| `POST /api/v1/coach/plans/:id/status` | `started` / `completed` / `discarded`, optional `workout_id` |

`POST /api/v1/coach` and `POST /api/v1/coach/plan` share one AI lock per user.
A second request answers `409 {"error":"ai_busy","activeKind":"coach"|"planner","retryAfterSeconds":N}`.

`POST /internal/planner/debug` on the MCP listener (`:8081`, header
`X-Internal-Secret`) returns `{ context, enginePlan }` for a username and never
writes to the database.

The planner calls the n8n workflow with:

```json
{ "sessionToken": "…", "displayName": "Josh", "today": "2026-12-08",
  "weightUnit": "lb", "request": { "minutes": 45, "focus": "auto", "energy": "normal", "avoid": [], "note": "" },
  "context": { "athlete": {}, "catalog": [], "balance": {}, "habits": {}, "neglected": [], "timeBudget": {} } }
```

Expected reply: `{ "plan": AiPlanDraft }`. The server strips code fences, ignores
any numbers in the draft, and fills reps, weight, rest and minutes from the
engine. A parse/validation failure retries once; a timeout, HTTP error, network
failure or missing URL goes straight to the engine fallback with a warning.

## MCP (port 8081)

`POST /mcp` with `Authorization: Bearer $MCP_BEARER_TOKEN` speaks JSON-RPC 2.0
Streamable HTTP, which is what n8n's MCP Client Tool uses
(`http://api:8081/mcp` inside compose).

Coach tools, each requiring `session_token`: `get_athlete_context`,
`get_recent_workouts`, `get_exercise_history`, `get_personal_records`,
`get_body_weights`, `get_splits`.

Planner tools (read-only, same `session_token`): `get_exercise_catalog`,
`get_exercise_recency`, `get_training_balance`, `get_habits`,
`get_load_suggestions`, `estimate_duration`, and the planner argument form of
`get_exercise_history` (`exercise_id` + `days`). Every query runs as
`ph_coach_ro`, filtered to the session's user and to `deleted_at IS NULL`.

## Checking it

```bash
npm --prefix server test        # unit tests (no database needed)
npm --prefix server run build
curl -s localhost:8080/healthz  # {"ok":true,"db":true,"version":"1.0.0"}
node server/dist/cli.js planner:untagged <username>  # exercises with no movement tag
```

Migrations create `ph_api` and `ph_coach_ro` if they do not exist and grant what
each needs (the coach role also gets `SELECT` on `sessions`, which is how it
resolves `session_token`). If the admin connection cannot create roles, the
grants are skipped with a warning and the server still starts.

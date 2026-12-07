# Home server API contract

> **Source.** Section 2 of the v3 build brief, reproduced verbatim. The home
> server (Josh's, out of scope for the app work) is built to this contract, and
> the app must match it exactly.

## 2. API contract (the app must match this exactly)

Base URL: whatever the user enters (`meta.serverUrl`), trailing slash trimmed.
Production will look like `https://api.<domain>`; dev mock is
`http://localhost:8787`.

### General rules

- JSON request and response bodies (`content-type: application/json`) except
  avatar upload/download.
- Authenticated endpoints need the header `Authorization: Bearer <token>`.
  Missing, invalid, or expired token → `401 {"error":"unauthorized"}`.
- Errors are always `{"error": "<code>"}` with the status codes listed below.
  Any other 5xx counts as a server error.
- Timestamps are ISO-8601 strings. Numbers are JSON numbers. UUID arrays are
  JSON arrays.
- CORS: the server allows the Netlify origin and `http://localhost:3000`. No
  cookies are used (`credentials: 'omit'`).

### 2.1 Health

`GET /healthz` (no auth)

`200 {"ok": true, "db": true, "version": "1.0.0"}`

### 2.2 Auth

| Request | Success | Errors |
|---|---|---|
| `POST /api/v1/auth/login` body `{"username": string, "password": string}` | `200 {"token": string, "user": {"id": uuid, "username": string, "displayName": string}}` | `401 {"error":"invalid_credentials"}`, `429 {"error":"rate_limited"}` |
| `POST /api/v1/auth/logout` (auth) | `204` | `401` |
| `GET /api/v1/me` (auth) | `200 {"id": uuid, "username": string, "displayName": string}` | `401` |

Accounts are created by Josh on the server. There is no sign-up, email
confirmation, or password reset in the app. Tokens last 180 days (sliding).

### 2.3 Sync

Synced tables (server table names; row keys use the same column names the app
sends to Supabase today, so keep the app's existing row-mapping code):
`profiles`, `gyms`, `muscle_groups`, `set_types`, `plates`, `equipment`,
`exercises`, `splits`, `split_days`, `workouts`, `workout_exercises`, `sets`,
`body_weights`.

Push in that order (foreign-key order). Confirm this list against Discovery and
report differences. Derived tables (e.g. `pr_records`) and `meta` / `outbox` are
never synced.

**`POST /api/v1/sync/push` (auth)**

- Max 200 changes per request. Send full rows (same shape as today's Supabase
  upsert). The server ignores the sent `user_id` and uses the token's user.
- Server rule: last-write-wins on `updated_at` (newer wins; ties accepted).

```json
{ "changes": [ { "table": "sets", "row": { "id": "…", "user_id": "…", "updated_at": "…", "deleted_at": null, "...": "full row" } } ] }
```

Response `200`:

```json
{ "accepted": ["<id>"], "stale": ["<id>"], "rejected": [ { "id": "<id>", "table": "<t>", "reason": "<short message>" } ] }
```

- `accepted`: saved.
- `stale`: server already had a newer version. Don't retry; the next pull brings
  it.
- `rejected`: invalid row (e.g. duplicate gym name). Don't retry; record as a
  sync issue.

Other errors: `400 {"error":"bad_request"}` (malformed batch), `401`,
`413 {"error":"too_large"}`.

**`GET /api/v1/sync/pull?cursor=<int>&limit=<int>` (auth)**

- `cursor` starts at `0`; `limit` default 500, max 1000.
- Response `200`: includes soft-deleted rows (`deleted_at` set) so deletes
  propagate. Rows from other users are never returned. The client loops until
  `hasMore === false`, saving `nextCursor` after each page. `nextCursor` is an
  opaque increasing integer; never compute it from timestamps.

```json
{ "changes": [ { "table": "workouts", "row": { "...": "full row" } } ], "nextCursor": 1234, "hasMore": false }
```

### 2.4 Avatar (auth)

| Request | Success | Errors |
|---|---|---|
| `PUT /api/v1/avatar`, body = raw image bytes, `Content-Type: image/jpeg`, `image/png`, or `image/webp`, max 2 MB | `200 {"avatarVersion": <unix ms number>}` | `400 {"error":"bad_image"}`, `413 {"error":"too_large"}` |
| `GET /api/v1/avatar` | `200` image bytes with the image content type | `404 {"error":"not_found"}` |
| `DELETE /api/v1/avatar` | `204` | |

The app stores `profiles.avatar_url = "server:<avatarVersion>"` so other devices
know a new avatar exists.

### 2.5 Coach (auth)

| Request | Success | Errors |
|---|---|---|
| `POST /api/v1/coach` body `{"question": string (1–1000 chars), "history"?: [{"role": "user" or "coach", "text": string ≤ 2000}] (max 6)}` | `200 {"id": uuid, "answer": string, "createdAt": iso}` (can take up to ~90 s) | `400 {"error":"bad_request"}`, `429 {"error":"busy"}`, `429 {"error":"daily_limit"}`, `502 {"error":"coach_failed"}`, `503 {"error":"coach_unavailable"}`, `504 {"error":"coach_timeout"}` |
| `GET /api/v1/coach/messages?limit=20` (max 50) | `200 [{"id", "kind": "question" or "daily", "question", "answer": string or null, "error": string or null, "createdAt"}]`, newest first | |

`answer` is plain text (no markdown). A daily message is an automatic morning
check-in the server generates.

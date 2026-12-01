# peakHEALTH v3 — App Progress Log

> One entry per phase, appended as each phase completes (v3 brief, standing rules).
> Each entry records: files changed, decisions made, anything uncertain, and
> anything Josh must do.

---

## Phase 0 — Discovery

**Status:** complete. No source files changed.

### Files changed

- `docs/v3/APP_DISCOVERY.md` (new) — the 11 sections the brief asks for, plus a
  "Surprises" section listing every place the brief and the repo disagree.

### Decisions made

None. Phase 0 is observation only.

### Anything uncertain

- `docs/v3/APP_AGENT_BRIEF.md` does not exist in the repo. I worked from the
  PDF extraction attached to the chat. It should be added from the original `.md`
  so later phases (and Josh) read the authoritative text.

### Questions raised and answered

| Question | Answer |
|---|---|
| No SyncEngine exists (only the outbox queue) — build it from scratch? | Yes, build to the brief's spec in Phase 3 |
| Push rows include `deleted` and `plate_config`? | Yes, send full rows |
| Node 22 (brief) vs Node 24 (repo)? | Keep Node 24, add `.nvmrc` + `engines` |
| Branch `v3-app` or `peakHEALTHv3`? | Rename to `v3-app` |
| Component tests need a renderer that isn't installed? | Add `@testing-library/react` + `user-event` |
| BottomBar has no overflow pattern for a 5th nav item? | Five equal items, shortening labels |

### Josh must do

- Add `docs/v3/APP_AGENT_BRIEF.md` from the original markdown.
- Skim `docs/v3/APP_DISCOVERY.md`, especially §12 (Surprises). **The big one:
  the app has no sync engine and no auth layer at all** — Phases 3 and 4 are
  builds, not ports.

---

## Phase 1 — API client, contract types, dev mock server

**Status:** complete.

### Files changed

| File | Change |
|---|---|
| `src/lib/sync/apiTypes.ts` | new — every request/response in §2, plus `SYNC_TABLES` in push order and the contract's numeric limits |
| `src/lib/sync/serverClient.ts` | new — `createServerClient({ baseUrl, getToken })`, `ApiError`, `isAllowedServerUrl`, `normaliseServerUrl` |
| `src/lib/sync/serverClient.test.ts` | new — 54 tests against a stubbed `fetch` |
| `scripts/dev-mock-api.mjs` | new — in-memory mock of every endpoint, Node built-ins only |
| `package.json` | added `mock:api` script, `engines.node: "24.x"`, and the three `@testing-library/*` devDependencies |
| `package-lock.json` | lockfile update for those devDependencies |
| `.nvmrc` | new — `24` |
| `docs/v3/APP_PROGRESS.md` | new — this file |

### Decisions made

1. **Contract fidelity.** `ApiError.kind` is exactly the brief's union. Two of the
   server's codes have no kind of their own, so they are preserved in `code`:
   - `too_large` (413) and `bad_image` (400) → `kind: "bad_request"`, original code kept.
   - `invalid_credentials` and `unauthorized` both → `kind: "unauthorized"`,
     distinguished by `code`, so the sign-in screen can say "wrong username or
     password" instead of "signed out".
2. **`not_peakhealth`.** `/healthz` is shape-checked. A 200 that is not the
   documented body throws `kind: "server"`, `code: "not_peakhealth"` — that is
   the fourth "Test connection" state in Phase 4.
3. **`deleted` and `plate_config` are sent.** Per Josh: push sends full rows, so
   the server tables need a `deleted` integer column and a `plate_config` JSON
   column. This will be stated explicitly in `docs/v3/API_CONTRACT.md` (Phase 6).
4. **Local input validation** in the client for the contract's own limits
   (>200 push changes, empty/oversized coach question, >6 history turns,
   >2000-char turns) — it throws `bad_request` without a round trip rather than
   inventing behaviour.
5. **`credentials: "omit"`** on every request; bearer token only when the token
   getter returns one; no cookie use anywhere.
6. **`.nvmrc`/`engines` added** so the brief's `[ -f .nvmrc ] && nvm install`
   step works. Node stays at 24 (the repo's tested version).
7. **Mock extras** that only affect the dev mock:
   - `MOCK_DB_DOWN=1` reports `db: false` from `/healthz`, so the "server
     reached but its database is down" UI state is clickable.
   - `MOCK_ORIGIN` adds CORS origins (comma-separated).
   - 10 consecutive failed sign-ins for a username return `429 rate_limited`.
   - `MOCK_COACH_ERROR=<code>` and `MOCK_DAILY=1` behave as the brief specifies.

### Verification

```
npm run typecheck   → exit 0
npm run lint        → exit 0
npm test            → 37 files, 417 tests passed (was 36/363 before this phase)
npm run build       → exit 0, 12 static pages, sw 80 URLs / 2.51 MB
npm run mock:api    → /healthz {"ok":true,"db":true,"version":"1.0.0"}
```

Manual check of the mock (curl + a throwaway Node fetch script):

```
GET  /healthz                    200 {"ok":true,"db":true,"version":"1.0.0"}
POST /api/v1/auth/login          200 token + {id, username, displayName}
POST /api/v1/sync/push           200 {"accepted":["w1","s1"],"stale":[],"rejected":[]}
GET  /api/v1/sync/pull?cursor=0  200 2 changes, nextCursor 2, hasMore false
POST /api/v1/coach               200 "You have pushed 1 workout and 1 set …"
GET  /api/v1/coach/messages      200 1 message, kind "question"
GET  /api/v1/me (no token)       401 {"error":"unauthorized"}
OPTIONS (http://localhost:3000)  204 access-control-allow-origin echoed
```

### Anything uncertain

- **Nothing is wired into the app yet.** No screen calls `serverClient`; Phase 1
  is the contract layer plus the mock, exactly as scoped.
- The mock's rate limiter is a convenience, not part of the contract. Remove or
  relax it if it gets in the way of manual testing.
- `navigator.onLine === false` is treated as `offline` before any fetch, per the
  brief. Desktop browsers report online while the server is unreachable; that
  path still becomes `offline` via the thrown `TypeError`.

### Josh must do

- **Nothing blocking.** Optional: with the mock running, confirm the startup line
  and `curl -s http://localhost:8787/healthz` yourself.
- Note: `npm ci` already reported 16 audit findings (1 critical) in transitive
  tooling before any v3 work. Out of scope here; recorded in APP_DISCOVERY §10.

---

## Phase 2 — Remove Supabase; storage-mode migration

**Status:** not started.

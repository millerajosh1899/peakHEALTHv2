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

**Status:** complete.

### Files changed

| File | Change |
|---|---|
| `src/lib/sync/supabase.ts` | **deleted** — the only module that imported the SDK |
| `src/lib/sync/supabase.test.ts` | **deleted** |
| `src/lib/db.ts` | added `version(4)` with the storage-mode upgrade; retired key names collected in `LEGACY_CLOUD_META_KEYS`; header comment |
| `src/lib/meta.ts` | six new keys (`serverUrl`, `authToken`, `authUser`, `pullCursor`, `syncIssues`, `lastSyncAt`) plus `needsServerSetup`, with typed accessors (`null` clears a key; the issue list is capped at 50) |
| `src/lib/sync/outbox.ts` | `StorageMode` is now `'local' \| 'server'`; reads `META_KEYS.storageMode`; wording |
| `src/lib/sync/rowMapping.ts` | **new** — `toServerRow` / `fromServerRow` |
| `src/features/data-management/components/DataManagementSettings.tsx` | removed the whole cloud-connection block (inputs, connect/test/disconnect handlers, `useLiveQuery` wiring) and put the "Home server sign-in coming soon" placeholder where it was |
| `src/features/data-management/repo.ts` | import apply queues only when `storageMode === 'server'` |
| `src/features/profile/components/ProfileSettings.tsx` | Account panel no longer mentions the old provider |
| `src/features/splits/repo.ts`, `src/features/splits/components/SplitsSettings.tsx` | comments only |
| `src/lib/ids.ts`, `src/lib/zod-schemas.ts`, `src/lib/repo.test.ts` | comments and one test value |
| `src/lib/db-migration.test.ts` | added the v3 → v4 migration suite |
| `src/lib/sync/outbox.test.ts` | **new** — replaces the deleted provider tests (mode default, round-trip, local queues nothing) |
| `src/lib/sync/rowMapping.test.ts` | **new** |
| `package.json`, `package-lock.json` | `npm uninstall @supabase/supabase-js` |

### Decisions made

1. **`needsServerSetup` is set only when the stored mode was not `'local'`.** A device
   that never turned cloud sync on gets no "cloud sync has moved" banner, because
   nothing moved for it. The comparison is `!== 'local'` rather than `=== '<old value>'`,
   so any legacy mode value is retired the same way.
2. **`version(4)` re-declares the identical store map.** The schema does not change;
   Dexie still requires every store in each `stores()` call, and a shipped version is
   never edited.
3. **The migration deletes no user data.** It only rewrites `meta.storageMode`, adds
   `needsServerSetup`, and deletes the three retired meta keys. `gyms`/`outbox` rows are
   asserted intact in the test.
4. **`rowMapping.ts` is new, not renamed.** Discovery found no mapping functions — rows
   already use the server's column names, so `toServerRow` copies the full row and
   `fromServerRow` re-derives `deleted` when the wire omits it. That flag powers
   `where('deleted').equals(0)`, so a pulled row without it would silently vanish from
   every screen.
5. **`setStorageMode` is currently unused by the UI** (only Phase 4 will call it). It is
   kept because the migration and Phase 3 both depend on the mode being writable.
6. **The placeholder lives where the old section was** (inside Data Management), so no
   other Settings row moves.

### Verification

```
npm run typecheck   → exit 0
npm run lint        → exit 0
npm test            → 38 files, 427 tests passed
                      (417 − 3 deleted provider tests + 5 outbox + 6 rowMapping + 2 migration)
npm run build       → exit 0, 12 static pages, sw 80 URLs / 2.51 MB
npx next dev        → GET / , /settings/ , /history/ , /analytics/ all 200 (local mode)
```

### Anything uncertain

- **The phase's done-when cannot hold literally.** `grep -rn -i supabase src` returns
  **5 lines**, and they are unavoidable: the v4 upgrade must name the retired keys to
  delete them, and the migration test must name them to assert they are gone.

  ```
  src/lib/db.ts:42                  LEGACY_CLOUD_META_KEYS = ["supabaseUrl", "supabaseAnonKey", "lastPulledAt"]
  src/lib/db-migration.test.ts:141  LEGACY_KEYS = ["supabaseUrl", "supabaseAnonKey", "lastPulledAt"]
  src/lib/db-migration.test.ts:172  { key: "storageMode", value: "supabase" }
  src/lib/db-migration.test.ts:173  { key: "supabaseUrl", value: "https://abc.supabase.co" }
  src/lib/db-migration.test.ts:174  { key: "supabaseAnonKey", value: "anon-key" }
  ```

  There is **no import, dependency or runtime code path** left: `src/lib/sync/supabase.ts`
  is gone and the SDK is uninstalled. The alternatives are to obfuscate the literals
  (`["supa", "base"].join("")`), which makes the migration unreadable, or to delete the
  migration test, which removes the proof the upgrade works. Josh's call.
- `docs/SYSTEM_DESIGN.md` and `DECISIONS.md` still describe the old cloud backend. Phase 6
  updates them.
- The avatar copy still describes a data URL only; server avatars arrive in Phase 4.

### Josh must do

- **Nothing blocking.** Worth a look: the wording of the Data Management placeholder.
- Confirm you are happy with the 5 remaining `supabase` strings above; if not, say which
  way you want them handled.

---

## Phase 3 — SyncEngine on the new protocol

**Status:** not started. Expect a build rather than a port: no engine, no triggers and no
single-flight guard exist today (see APP_DISCOVERY §4).

# peakHEALTH v3 — App Progress Log

> One entry per phase, appended as each phase completes (v3 brief, standing rules).
> Each entry records: files changed, decisions made, anything uncertain, and
> anything Josh must do.

---

## Phase 0 — Discovery

**Status:** complete. No source files changed.

### Files changed

- `docs/v3/DISCOVERY.md` (new) — the 11 sections the brief asks for, plus a
  "Surprises" section listing every place the brief and the repo disagree.

### Decisions made

None. Phase 0 is observation only.

### Anything uncertain

- `docs/v3/AGENT_BRIEF.md` does not exist in the repo. I worked from the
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

- Add `docs/v3/AGENT_BRIEF.md` from the original markdown.
- Skim `docs/v3/DISCOVERY.md`, especially §12 (Surprises). **The big one:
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
| `docs/v3/PROGRESS.md` | new — this file |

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
  tooling before any v3 work. Out of scope here; recorded in DISCOVERY §10.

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

**Status:** complete. Built from scratch, as flagged in DISCOVERY §4 — there was no
engine, no trigger and no single-flight guard to keep.

### Files changed

| File | Change |
|---|---|
| `src/lib/sync/engine.ts` | **new** — `createSyncEngine({ getClient })`: push, pull, LWW merge, PR rebuild, status, single-flight |
| `src/lib/sync/runtime.ts` | **new** — the app-wide engine singleton, `syncNow()`, and `startSyncTriggers()` |
| `src/lib/sync/syncBus.ts` | **new** — write-notification bus (breaks the outbox ⇄ engine import cycle) |
| `src/lib/sync/useSync.ts` | **new** — `useSync()`: status, mode, pending count, issues, last sync, signed-in user, `syncNow` |
| `src/lib/sync/engine.test.ts` | **new** — 15 tests against a fake client |
| `src/lib/sync/outbox.ts` | `enqueueOutbox` emits the write notification after queueing |
| `src/components/layout/AppBootstrap.tsx` | starts the triggers on mount, cleans them up on unmount |
| `scripts/dev-mock-api.mjs` | a clear message when the port is already taken (instead of an `EADDRINUSE` stack) |

### Decisions made

1. **The engine is UI-agnostic and takes a `getClient` factory.** Tests inject a fake
   directly; the app passes a factory that reads `meta.serverUrl` each run, so changing
   servers needs no re-wiring and no address is hard-coded.
2. **The single-flight guard lives inside the factory, not at module scope.** Concurrent
   triggers share one pass (`inFlight`), and separate engine instances in tests cannot
   interfere with each other.
3. **`run()` never rejects.** Every failure becomes a status, so a trigger can call
   `void syncEngine.sync()` from a timer or an event listener without an unhandled
   rejection.
4. **Push order** is `SYNC_TABLES` order, then `queued_at` inside a table; batches are
   ≤ 200 across that single ordered stream. When the server settles a row id, **every**
   outbox entry for that row goes — a row written three times is one row on the server.
   Entries the server does not mention stay for the next run.
5. **An unreadable outbox payload is dropped and recorded as an issue.** It can never
   succeed, and leaving it would wedge the queue behind it forever.
6. **Pull applies rows and the cursor in one transaction per page**, so an interrupted
   pull can never skip a page. A tie on `updated_at` applies the server's copy, matching
   the server's "ties accepted" rule on push.
7. **A non-advancing cursor ends the pull**, even if the server still says `hasMore`.
   Without that guard a misbehaving server is an infinite loop.
8. **PR boards are rebuilt once, after the last page**, from the pulled sets → their
   `workout_exercises` links → exercise ids, via `rebuildBoardsForExercises` (PR-11).
9. **Counts come from live Dexie queries, not from the engine.** `useSync` reads
   `pendingOutboxCount`, `getSyncIssues`, `getLastSyncAt` and `getAuthUser` through
   `useLiveQuery`, so a local write updates the badge with no polling; the engine's own
   state is only `status` + `error`.
10. **`unauthorized` clears the token only.** `authUser` and every row stay, and the
    status becomes `signed_out` — the brief's "never delete data automatically".
11. **AD-10 deviation (flag for review):** the engine imports
    `@/features/prs/repo`, not the `@/features/prs` barrel. The barrel also re-exports
    the PR React components, and the engine is reachable from the root layout through
    `AppBootstrap`, so the barrel would pull those components into every route's first
    load. `features/data-management/repo.ts` already imports the same module this way.

### Verification

```
npm run lint        → exit 0
npm run typecheck   → exit 0
npm test            → 39 files, 442 tests passed  (427 + 15 engine)
npm run build       → exit 0, 12 static pages, sw 79 URLs / 2.49 MB
```

Every test the brief asks for is present in `engine.test.ts`:

| Brief's test | Test name |
|---|---|
| push ordering and batching (450 sets → 3 batches) | "sends in SYNC_TABLES order, in batches of at most 200" (452 rows → 200/200/52) |
| accepted / stale / rejected handling | "clears accepted, stale and rejected rows, and records only the rejections" + "keeps entries the server did not mention" |
| pull paging with the cursor persisted per page | "walks every page, persisting the cursor after each one" (cursors 0 → 10 → 20, final 30) |
| LWW (older incoming row ignored) | "keeps the newer row (last write wins on updated_at)" |
| 401 → signed_out with data intact | "signs out on 401, clears the token, and keeps every row" |
| no sync in local mode | "does nothing in local mode" |

Also covered: starting from a stored cursor, PR rebuild wiring, non-advancing-cursor guard,
unreadable payload, unlisted-entry retention, `signed_out` with no token, offline keeps the
outbox, concurrent triggers share one pass, and subscribers are notified.

**End-to-end against the real dev mock** (a temporary test, since deleted — a suite that
needs a live server is a flaky suite): login → push 3 rows (outbox drained) → queue a gym
whose name duplicates `Home Gym` (one sync issue recorded, outbox drained) → clear the
local tables, reset the cursor to 0, sync again → both gyms and the set came back and the
cursor advanced. That is the whole push/reject/pull cycle through the real HTTP client.

### Anything uncertain

- **The engine is dormant in the running app until Phase 4.** There is no sign-in UI yet,
  so no device is in `server` mode; the triggers start, see `local`, and return without a
  request. That is the intended state after this phase, not a bug.
- Nothing yet consumes `useSync()`; Phase 4's Settings section and Phase 5's Coach screen
  are its consumers. The sync-issue list has storage and a cap, but no viewer.
- The 60 s interval ticks in local mode too. It is a single indexed read that returns
  immediately; gating the timer on the mode would add bookkeeping for no measurable gain.
- Dev note found while verifying: a forgotten `npm run mock:api` leaves the port taken and
  the next mock dies with `EADDRINUSE`. It now says so in plain language and suggests
  `PORT=8788`.

### Josh must do

- **Nothing blocking.** There is no UI to click yet — Phase 4 adds the Server connection
  section that makes this engine reachable.
- Optional: say whether you want the AD-10 barrel deviation above kept.

---

## Freebuff Sites preview (publishing, not a phase)

**Status:** deployed and published. No app source changed.

### What changed

| File | Change |
|---|---|
| `next.config.ts` | the static export is off **only** when OpenNext sets `NEXT_PRIVATE_STANDALONE`; every other `npm run build` is unchanged |
| `package.json` | `next` 16.4.0 → **16.4.1 (exact)**; `@opennextjs/cloudflare@1.20.12` + `wrangler@4.148.0` devDependencies; `@aws-sdk/credential-provider-ini` override to 3.973.32 |
| `package-lock.json` | lockfile for the above |
| `.gitignore` | `/.open-next/`, `/.wrangler/`, the two generated Freebuff configs |

### Why

- The adapter supports no older 16.x (the Publish button's error), so Next moves
  to 16.4.1 — the app builds, lints, typechecks and tests the same on it.
- OpenNext packages `.next/standalone`; a static export leaves nothing to package.
  Its build step sets `NEXT_PRIVATE_STANDALONE` (its own standalone switch)
  before running `next build`, which is the only signal the config can see.
- The adapter install aborted on a registry race: npm serves metadata for
  `@aws-sdk/credential-provider-ini@3.973.33` before its tarball (HTTP **404**,
  reproducible). The override pins 3.973.32, whose tarball downloads.

### Verification

```
npm ci               → exit 0 (override honoured, adapter 1.20.12 installed)
npm test             → 39 files, 442 tests passed
npm run build        → exit 0, static export intact: out/index.html, out/sw.js,
                       79 URLs / 2.49 MB — the Netlify artifact is unchanged
workerd (wrangler dev,
  local bindings)    → /, /settings/, /history/, /analytics/,
                       /manifest.webmanifest all 200 on the packaged Worker
```

Deployed preview (published, framework R2 cache auto-provisioned; **no** user
DB, storage or secrets existed and nothing was touched):
https://peakhealth-uy3rb5-preview.freebuff.site

On the live origin: HTML/JS/CSS/manifest content types correct, the client DB
opens with all 16 stores, and Settings → Data Management shows the
"Home server sign-in coming soon" placeholder with export/import and no old
provider copy.

### Redeployed for Phases 4 and 5

The published build was from `2026-12-01T03:08Z`, before Phase 4, so the preview
was two phases stale: four nav items, and `/coach/` returned 404. Rebuilt with
`sites_prepare_next` and redeployed to **preview** at commit `ddc62db`
(`requestId` `coach-phase5-preview-20261202a`, receipt `succeeded`,
`deployed_at` `2026-12-02T02:26:22Z`, still `published: true`).

On the live origin after the redeploy: `/`, `/coach/`, `/settings/` and
`/manifest.webmanifest` all 200 with the right content types; the nav shows
Dashboard, History, Analytics, Coach and Settings; `/settings/` now carries the
"Server connection" section; `/coach/` prerenders its heading and the loading
skeleton, with the connect message and the footer note following after
hydration. Production is still unpublished, and the redeploy added no user DB,
storage or secrets (only the framework R2 cache that already existed).

### Still open

- **`/sw.js` is 404 on the Sites origin** (one console error), so the PWA does
  not install or work offline there. The service worker comes from the static
  export (`out/sw.js`), and the Worker build has no `out/` to precache. Netlify
  is unaffected.

### Josh must do

- Decide the PWA story for Sites: serve the service worker from the Worker
  (a separate piece of work), keep offline install Netlify-only, or drop the
  3.973.32 override once the registry publishes 3.973.33 (`npm uninstall
  --save-dev @opennextjs/cloudflare wrangler` too, if you don't want to keep
  republishing from this machine).

---

## Phase 4 — Settings: Server connection, sign-in, migration, avatars

**Status:** complete. A build, not a port: no auth UI existed (DISCOVERY §7).

### Files changed

| File | Change |
|---|---|
| `src/lib/sync/connection.ts` | **new** — Test connection, save/forget the address, sign in/out, move this device's data onto the account in one Dexie transaction |
| `src/lib/sync/connection.test.ts` | **new** — 24 tests |
| `src/lib/sync/avatar.ts` | **new** — `server:<version>` avatars: upload (≤ 2 MB, the 3 contract types, resized), display through a cached object URL, delete |
| `src/lib/sync/avatar.test.ts` | **new** — 12 tests |
| `src/lib/sync/useServerAvatar.ts` | **new** — resolves a `server:` avatar to a blob URL, falling back to the initial |
| `src/lib/sync/useSync.ts` | added `useStorageMode()` for screens that need only the mode |
| `src/lib/image.ts` | added `resizeImageToBlob` (512 px); both sizes share one square-crop pipeline |
| `src/components/ui/Avatar.tsx` | resolves server avatars; now a client component |
| `src/features/profile/components/ProfileSettings.tsx` | the avatar uploads to the server in server mode and is deleted there; the account panel points at Server connection |
| `src/features/data-management/repo.ts` | added `clearUserData()` — sign-out erase keeps `meta` |
| `src/features/data-management/components/ServerConnectionSettings.tsx` | **new** — the whole section |
| `src/features/data-management/components/ServerConnectionSettings.test.tsx` | **new** — 10 component tests |
| `src/features/data-management/components/DataManagementSettings.tsx` | the "coming soon" placeholder is now a button that opens the new section |
| `src/app/settings/page.tsx` | new "Server connection" section, after Data Management |
| `eslint.config.mjs` | ignores the Sites build outputs — lint OOM'd parsing `.open-next/` |

### Decisions made

1. **Every connection function takes a client factory** (`createClient`), as the sync
   engine's `getClient` does, so tests drive it with a fake and the app passes
   nothing. The component takes the same optional prop.
2. **Test connection maps failures to the brief's four messages:** an unroutable
   or unreachable host is "can't reach"; a reachable host that is not this API
   (404, 400, a non-JSON 200, or OpenNext's `not_peakhealth`) is "doesn't look
   like a peakHEALTH server"; a 5xx from a proxy is "can't reach" rather than a
   strange product.
3. **`cancelMoveToAccount` also clears `authUser`,** not just the token. The
   brief says logout + clear the token + stay local; keeping the user would show
   "Signed out of <server>" the instant the dialog was dismissed. Flagged.
4. **A "Save address" button exists.** The brief requires trimming before
   saving and a "Forget server (shown when signed out but an address is saved)",
   which needs a way to save without signing in. It appears only when the typed
   address is valid and differs from the saved one.
5. **`clearUserData()` is a new repo function, separate from `resetDatabase()`.**
   "Also erase workout data on this device" must not wipe the theme, nav
   orientation, weight unit or the seed flag, so it clears the 13 synced tables,
   `pr_records` and `outbox` inside one transaction and leaves `meta` alone.
6. **`Avatar` became a client component** so every avatar (SideNav, Profile,
   lists) resolves `server:` in one place. Only those two files import it.
7. **The server-avatar cache holds one version,** revoking the old object URL
   when a new version arrives and on sign-out. One account has one avatar, so
   reference counting would be bookkeeping without a reader.
8. **The address field keeps `edited` apart from `meta.serverUrl`.** Typing,
   signing in and "Change server" (which pre-fills the old address for editing)
   then never fight each other, and no effect has to reset the input.
9. **No new dependencies.** The 256 px data URL and the 512 px upload share one
   canvas pipeline; the component tests use the already-installed testing library.
10. **Placing it after Data Management** keeps the brief's Settings order and
    puts the section directly under the button that opens it.

### Verification

```
npm run typecheck   → exit 0
npm run lint        → exit 0
npm test            → 42 files, 488 tests passed (was 39/442)
npm run build       → exit 0, 12 static pages, sw 79 URLs / 2.49 MB
```

The brief's test list, and where each lives:

| Brief's test | Where |
|---|---|
| URL validation UI | `ServerConnectionSettings.test.tsx` — the message and the disabled Sign in |
| Test connection states (ok, db down, unreachable, not a peakHEALTH server) | 4 component tests + 3 module tests |
| change-server flow (pending warning, data kept, cursor reset, re-upload) | `connection.test.ts` sign-out/sign-in tests |
| forget server | `connection.test.ts` "forgets the address and its user, keeping every row" |
| sign-in success (rows rewritten and queued, mode switched) | `connection.test.ts` + the connected-status component test |
| different-account confirm and cancel | `connection.test.ts` both paths |
| sign out with and without erase | `connection.test.ts` both paths |
| signed_out state | `connection.test.ts` + the pre-filled username component test |
| avatar server display path | `avatar.test.ts` with a fake client |

### Anything uncertain

- **`Save address` is my reading of two brief lines** ("trim spaces and trailing
  slashes before saving", "Forget server (shown when signed out but an address is
  saved)"). If you meant "the address is only ever saved by signing in", say so and
  the button goes.
- **Signing in writes every row twice** (one `put` plus one outbox `add` per row)
  inside the single transaction the brief asks for. A large library makes the first
  upload long; the engine still pushes in batches of 200.
- **The change-server, sign-out and move dialogs are module-tested, not
  UI-clicked.** Radix Dialog needs a `ResizeObserver` that jsdom does not have;
  the inline states (validation, Test, sign-in, signed-out pre-fill, banner) are
  the component tests.
- `grep -rn -i supabase src` still matches only `db.ts` and the v4 migration
  test, as Phase 2 recorded. No user-facing copy mentions it, `publishable` keys,
  sign-up or email confirmation.
- The migration flag clears on a successful sign-in and when the banner is
  dismissed (the brief's two triggers).

### Josh must do

- With `npm run mock:api` and `npm run dev`: Test connection
  (`http://localhost:8787`) → sign in as `josh` / `devpassword123` → log a workout
  and watch pending reach 0. Then a wrong address (`http://localhost:9999`) for
  the friendly "can't reach" message, and `wife` / `devpassword123` for the
  different-account dialog.
- Nothing blocking; decide whether you want the `Save address` button kept.

---

## Phase 5 — Coach screen

**Status:** complete, except the one Playwright test, which cannot launch here
(see Verification) — every component test passes.

### Files changed

| File | Change |
|---|---|
| `src/features/coach/logic/conversation.ts` | **new** — every sentence the screen shows, `buildHistory` (last 6 turns, 2000-char trim), `buildConversation`, `newestDaily`, `stopMessage`, and `syncWithin` (the 10 s pre-ask wait) |
| `src/features/coach/components/CoachScreen.tsx` | **new** — the screen: connect/signed-out gate, the messages fetch, and the ask flow |
| `src/features/coach/components/DailyCheckInCard.tsx` | **new** — the top card, hidden when there is no `kind: "daily"` message |
| `src/features/coach/components/CoachThread.tsx` | **new** — the conversation, oldest first, plus the "Coach is thinking…" line |
| `src/features/coach/components/AskBox.tsx` | **new** — multiline box, `n/1000` counter, Ask disabled while empty or waiting, the error line |
| `src/features/coach/components/CoachScreen.test.tsx` | **new** — 21 tests |
| `src/features/coach/index.ts` | **new** — the feature barrel (AD-10) |
| `src/app/coach/page.tsx` | **new** — the route; a client boundary, nothing else |
| `src/components/layout/nav-items.ts` | **Coach** between Analytics and Settings (`Sparkles`). One `NAV_ITEMS` array, so SideNav and BottomBar both show it; no other item changed |
| `e2e/coach.spec.ts` | **new** — the local-mode Playwright smoke test |

### Decisions made

1. **A new `src/features/coach/` feature**, one component per section of the
   brief's layout. Every user-facing sentence lives in `logic/conversation.ts`, so
   the brief's copy is one greppable list and a test asserts it without rendering.
2. **The client is a prop again** (`createClient`), exactly like Phase 4. The
   default builds a client per request whose token comes from `meta.authToken`, so
   nothing here knows an address.
3. **The pre-ask sync is a race against a 10 s timer:** `syncWithin` waits for
   `syncNow()` or the deadline, whichever comes first, and a failed sync is
   ignored — the ask reports its own error. `syncWaitMs` is a test seam so the
   "asks anyway" test runs in 20 ms without fake timers.
4. **The messages fetch is one `GET /api/v1/coach/messages` per mount**, tagged
   with the address it came from. Signing out and into a different server cannot
   show the previous account's conversation, and asking never refetches, so a
   question is never listed twice.
5. **The gate is a single live query** over `storageMode` + `serverUrl` +
   `authToken` rather than three, so the connect message cannot flash while they
   resolve at different times. Local mode, no address, or no token → the connect
   `EmptyState`; the address also needs no `connection.ts`, so the route does not
   pull in the data-management repo.
6. **`unauthorized` from an ask switches the screen to the connect state** (the
   Phase 3 rule: token cleared, `signed_out`), which means the composer — and the
   typed question in it — goes with it. Flagged below.
7. **The daily card shows `answer ?? question`.** A daily message has both
   fields; the check-in's text is whichever side the server filled in.
8. **`buildHistory` trims each turn to 2000 characters** instead of letting the
   client reject the question as `bad_request`. Long answers then cost their tail,
   not the question itself.
9. **Kinds the brief does not name** (`rate_limited`, `not_found`,
   `bad_request`) use the unavailable sentence. No new copy was written.
10. **"Data Management" is the connect state's link text** — the section's own
    name, not a new sentence. Next renders the stored `/settings/` as `/settings`
    in the anchor; the router still lands on the section.
11. **Nav order and placement:** Coach sits before Settings (Settings stays last),
    which is the only ordering the brief leaves open. `BottomBar` has **no**
    overflow pattern, so the fifth item relies on the existing `flex-1` shrink:
    at 390 px that is ~56 px of content per item and "Dashboard" at 11 px is
    ~54 px — it fits, but at the edge. Flagged for Josh's call.

### Verification

```
npm run typecheck   → exit 0
npm run lint        → exit 0
npm test            → 43 files, 509 tests passed (was 42/488)
npx vitest run src/features/coach → 21 passed
npm run build       → exit 0, 12 static pages (now includes /coach), sw 81 URLs / 2.54 MB
npx playwright test e2e/coach.spec.ts → FAILED: the browser cannot launch here
```

The Playwright failure is the environment, not the test: `npx playwright install
chromium` downloaded the headless shell, but starting it fails with
`libglib-2.0.so.0: cannot open shared object file`. `npx playwright install-deps
chromium` needs `sudo`, and this sandbox refuses it
(`sudo: The "no new privileges" flag is set`). On Josh's machine the command in
"Josh must do" installs the libraries. **The `/coach` page itself was not viewed
in a browser.**

The brief's test list, and where each lives:

| Brief's test | Where |
|---|---|
| component tests for each state with a mocked client | `CoachScreen.test.tsx` — 21 |
| local mode / no token → the connect message | 2 tests (local mode, saved address without a token); both assert `coachMessages` was never called |
| offline / busy / daily_limit / unavailable / server / timeout | 8 `it.each` cases, each asserting the sentence and that the question stays in the box |
| unauthorized → signed out, with a link to Data Management | 1 test, including the link's `href` |
| the daily card, and its absence | 2 tests |
| conversation list oldest to newest | 1 test: the server's newest-first list plus a session question |
| the ask flow (sync first, trimmed question, box cleared) | 2 tests — order `[sync, ask]`, and the 20 ms "asks anyway" case |
| history is the last ≤ 6 turns | 1 component test (four questions → 6 turns) + 2 pure `buildHistory` tests |
| plain text with `whitespace-pre-wrap`, no markdown | 1 test: `**Bold**` stays literal, no `<strong>` |
| Ask disabled while empty or waiting | 1 test with a pending promise and the loading line |
| Playwright: `/coach` in local mode | `e2e/coach.spec.ts` — written, not run here |

### Anything uncertain

- **The fifth `BottomBar` item is at the edge of fitting** (§6's "if space is
  tight … if there is no overflow pattern, stop and ask"). There is no overflow
  pattern, and nothing is tight *yet* at ~56 px per item, so the item went in with
  the existing classes and no other item changed. If you want an overflow
  pattern instead, tell me which shape.
- **`unauthorized` loses the typed question** with the composer (decision 6).
  Every other failure keeps it.
- **The daily check-in is per mount.** A check-in generated while the screen is
  open appears on the next visit; the brief does not ask for polling.
- **`Answer` text in the list is `text-muted`**, question text `text-fg`; the
  brief fixes no styling for the two, only that answers are plain text.
- Nothing else deviates: no markdown, no `dangerouslySetInnerHTML`, no new
  dependencies, no Dexie migration (session Q&As are component state, as §5 says
  "this session").

### Josh must do

```bash
sudo npx playwright install --with-deps chromium   # installs the system libs
npm run test:e2e:only                              # runs e2e/coach.spec.ts against out/
```

- With `npm run mock:api` and `npm run dev`: ask a question and get the canned
  answer. Then `MOCK_COACH_ERROR=coach_unavailable npm run mock:api` and confirm
  the friendly message; `MOCK_DAILY=1 npm run mock:api` and confirm the daily card.
- Decide the `BottomBar` question above; nothing else is blocking.

---

## Phase 6 — CSP, cleanup, docs

| File | Change |
|---|---|
| `netlify.toml` | CSP `connect-src` → `'self' https: http://localhost:* http://127.0.0.1:*` (was `https://*.supabase.co wss://*.supabase.co`), with the brief's comment; `img-src` lost its old cloud host too and now allows `https:` + loopback next to `data: blob:`. Every other header and directive is unchanged. |
| `docs/SYSTEM_DESIGN.md` | §1.1 text + diagram (Dexie → `serverClient` → home server API, storage modes `local`/`server`), §3.3 `meta` keys replaced with the Phase 2 set, §4 outbox/push (batches ≤ 200, `accepted`/`stale`/`rejected`, `syncIssues`), §6 replaced by "Home server API" pointing at `docs/v3/API_CONTRACT.md`, §7 sync engine rewritten (cursor pull, LWW, `signed_out`, failure handling), §11 security posture (Bearer token, no keys, CSP, address validation), new §13 "Coach screen" |
| `docs/archive/legacy-cloud-server-design.md` | **new** — the old §6 (cloud schema, RLS, storage bucket), moved out with a provenance header |
| `docs/v3/API_CONTRACT.md` | **new** — Section 2 of the brief, verbatim |
| `docs/DECISIONS.md` | two entries reworded so the removed cloud SDK is described without its old literal |
| `README.md` | "Home server sync (optional)" (mock, dev credentials, Settings path), `npm run mock:api` script row, sync bullet in Architecture, `docs/v3/` links |

### Checks

- `grep -rn -i supabase` (excluding `node_modules`, `out`, `.open-next`,
  `freebuff-sites-build`, `.wrangler`) matches **only** `docs/archive/` and
  `docs/v3/`, plus the five legacy strings Phase 2 already flagged:
  `src/lib/db.ts:42` (the key names the v4 upgrade deletes) and
  `src/lib/db-migration.test.ts` (the test that seeds them). Renaming those
  would break the migration they exist to prove.
- typecheck 0 · lint 0 · **43 files / 509 tests passed** · build 0 · 12 static
  routes incl `/coach` · service worker 81 URLs / 2.54 MB.

### Josh must check

- **`img-src` decision.** The brief said replace "the Supabase entries"
  (plural), so `img-src` lost its old host as well. It now mirrors
  `connect-src`'s scheme allowance so avatars from a home server load. No domain
  was added.
- **`upgrade-insecure-requests` is still on** and upgrades plain-http requests,
  so watch the browser console when testing the mock at
  `http://localhost:8787`. Chrome exempts loopback, but it is worth one look on
  your machine.
- **README says Node 24, not the brief's "Node 22 via nvm".** `package.json`
  (`engines: 24.x`) and `netlify.toml` (`NODE_VERSION = "24"`) both target 24;
  say if you want 22 and I'll change all three together.

---

## Repo setup for the implementation guide

The implementation guide names its own branch and document paths, so the repo now
matches them (nothing else changed):

- Branch **`v3-home-server`**, created from `v3-app` at `816d237` — the branch
  the guide's Stage 6.1 creates and Stages 7, 9 and 11 use.
- `docs/v3/DISCOVERY.md`, `docs/v3/PROGRESS.md`, `docs/v3/AGENT_BRIEF.md` — the
  same three documents under the names the guide's prompts use. Every reference
  in the repo was updated, and none of the old names remain.
- The guide says `main`; this repo's mainline is **`master`**, and it was not
  renamed. Stage 11's pull request targets `master`.
- `AGENT_BRIEF.md` is still a **partial import**: only section B.6 has been
  supplied. The guide's Stage 6.1 copies the full file from `~/Downloads`.

---

## Home server (`server/`) — Stage 6 Phases 1–5

Built the backend the app is already written against, to
`docs/v3/API_CONTRACT.md`. Everything new lives in `server/`; the only root
changes are a `.dockerignore` (the image is built from the repo root) and two
ignore lines so the app's own typecheck/lint/build never see `server/`
(`tsconfig.json` `exclude`, ESLint `ignores`).

### What is in it

- **`server/src/schema.ts`** — the 13 synced tables with the columns and value
  shapes of `src/lib/db-types.ts` (including `deleted` 0/1 and `plate_config`
  JSON), plus `users`, `sessions` and `coach_messages`.
- **`server/src/migrate.ts`** — idempotent `CREATE TABLE IF NOT EXISTS` +
  `ADD COLUMN IF NOT EXISTS` on boot, one shared `sync_seq_seq` for every table
  (so the pull cursor is monotonic across tables), the live-gym-name unique
  index, and grants for `ph_api` / `ph_coach_ro`. Retries every 15 s while
  Postgres is still starting.
- **REST on 8080** — exactly the contract's nine endpoints, including
  `accepted`/`stale`/`rejected` (tie = accepted), soft-deleted rows in pulls,
  avatar bytes on disk under `AVATAR_DIR` with magic-byte validation, the coach
  webhook (`X-Webhook-Secret`, markdown stripped, 90 s budget, per-user busy
  lock, daily limit in `APP_TIMEZONE`) and `POST /internal/daily-summary/run`.
- **MCP on 8081** — Streamable HTTP JSON-RPC behind `MCP_BEARER_TOKEN`, with
  `initialize` / `tools/list` / `tools/call` and the six read-only tools, each
  resolving `session_token` via `sessions` and filtering on `user_id` and
  `deleted_at IS NULL`.
- **CLI** — `node dist/cli.js user:create <username> --display "Name"` (hidden
  password prompt, scrypt, initial profile row) and `user:list`.

### Checks

- `server`: typecheck 0, `npm run build` 0 (`dist/server.js`, `dist/cli.js`),
  **30/30 unit tests** via `node --test`.
- **End-to-end smoke: 28/28** against an embedded Postgres (PGlite) running the
  built code: migrations twice, health, login/me/logout, push accept + stale +
  duplicate-gym rejection + spoofed `user_id`, cursor pull paging, avatar
  put/get/delete + bad bytes, coach webhook (header, payload, markdown stripped),
  coach history order, daily summary create/skip, CORS exact-origin, MCP 401 /
  initialize / tools list / three tool calls / unknown tool. The harness lived in
  `/tmp` and is not committed.
- Root app: `npm test` and `npm run build` re-run after the change (results
  below).
- **Docker was not built**: `docker` is not installed in this VM, so
  `docker compose build api` is unverified here.

### Things worth knowing

- Synced row ids are `TEXT` (every id the app has ever generated is accepted);
  `users`, `sessions` and `coach_messages` use `UUID`.
- `GET /api/v1/avatar` requires the Bearer token, following the contract's
  “Avatar (auth)” heading.
- `ph_coach_ro` is also granted `SELECT` on `sessions`; that is how the MCP
  resolves `session_token` without giving the coach role write access.
- Uploading or deleting an avatar writes `profiles.avatar_url` and bumps
  `sync_seq`, so the change reaches other devices on their next pull.
- `N8N_WEBHOOK_SECRET` is sent as **`X-Webhook-Secret`**, as this spec says (the
  earlier implementation guide said `X-PH-Secret`).
- `server/README.md` documents every environment variable, the compose build,
  the webhook payload and the MCP endpoint.

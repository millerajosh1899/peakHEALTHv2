# peakHEALTH v3 — App Discovery (Phase 0)

> **Status:** Phase 0 complete. **No source files were changed.**
> Scope: frontend app only (`peakHEALTHv2` Next.js PWA). Recorded from the state of
> branch `peakHEALTHv3` at commit `197ac92` ("Build v0.1.1 enhancements…").
>
> Everything below is what the code actually contains. Where the brief assumes
> something exists that does not, it is called out explicitly in
> [§12 Surprises](#12-surprises-flagged-for-josh) so later phases are not built on
> a wrong premise.

---

## 1. `grep -rn -i "supabase"` (excluding `node_modules`)

| File | What it contains |
|---|---|
| `package.json` | dependency `@supabase/supabase-js: ^2.118.0` |
| `package-lock.json` | the resolved tree for that dependency |
| `netlify.toml` | CSP `img-src` and `connect-src` allow `https://*.supabase.co` / `wss://*.supabase.co` |
| `src/lib/sync/supabase.ts` | the **only** module that imports the SDK (credentials, client, connection test) |
| `src/lib/sync/supabase.test.ts` | unit test for the credential round-trip / storage-mode flip |
| `src/lib/sync/outbox.ts` | `storageMode` type `'local' \| 'supabase'`; doc comments |
| `src/lib/db.ts` | doc comment ("Supabase is never queried directly") |
| `src/lib/db-types.ts` | doc comment on `MetaEntry` |
| `src/lib/ids.ts` | doc comment (AD-9) |
| `src/lib/repo.test.ts` | writes `meta.storageMode = "supabase"` to exercise the outbox path |
| `src/lib/zod-schemas.ts` | `avatar_url` max length comment |
| `src/features/splits/repo.ts` | doc comment |
| `src/features/splits/components/SplitsSettings.tsx` | doc/user-facing copy |
| `src/features/data-management/repo.ts` | `if (storageMode === "supabase")` → enqueue outbox on import |
| `src/features/data-management/components/DataManagementSettings.tsx` | the entire "Cloud sync (Supabase)" Settings section |
| `src/features/profile/components/ProfileSettings.tsx` | "Account" panel copy + avatar comments |
| `docs/SYSTEM_DESIGN.md` | §1.1 diagram, §4, §6 (schema/RLS/storage), §7 (sync engine), §11 |
| `docs/DECISIONS.md` | assorted rationale |

**Runtime code that actually depends on Supabase is small:** one SDK import in one
file (`src/lib/sync/supabase.ts`), one type union in `outbox.ts`, one Settings
section, one branch in the import apply layer, and the CSP entries.

---

## 2. `grep -rn "lastPulledAt\|storageMode\|enqueueOutbox\|avatar" src`

| Term | Where | Meaning |
|---|---|---|
| `lastPulledAt` | `src/lib/meta.ts` (`META_KEYS.lastPulledAt`), `src/lib/db-types.ts` (comment) | declared constant only — **never read or written by any code** |
| `storageMode` | `src/lib/sync/outbox.ts` (read/write/`STORAGE_MODE_KEY`), `src/lib/repo.test.ts`, `src/features/data-management/repo.ts`, `src/features/data-management/components/DataManagementSettings.tsx` | the real mode switch |
| `enqueueOutbox` | `src/lib/sync/outbox.ts` (definition), `src/lib/repo.ts` (3 call sites), `src/features/profile/repo.ts`, `src/features/data-management/repo.ts` | the only push-side machinery that exists |
| `avatar` | `src/components/ui/Avatar.tsx`, `src/features/profile/components/ProfileSettings.tsx`, `src/lib/image.ts`, `src/lib/db-types.ts` (`Profile.avatar_url`), `src/lib/seed.ts`, `src/lib/zod-schemas.ts`, `src/features/data-management/logic/{v2-json-schemas,v2-csv-export,v2-csv-import,roundtrip.test}.ts`, `src/components/layout/SideNav.tsx` | data URL (256 px PNG) stored in `profiles.avatar_url`; no storage provider, no signed URLs, no versioning |

---

## 3. Files importing `@supabase/supabase-js`

**Exactly one:** `src/lib/sync/supabase.ts`.

It does four things and nothing else:

| Export | Job |
|---|---|
| `getSupabaseCredentials()` | read `meta.supabaseUrl` + `meta.supabaseAnonKey`, or `null` |
| `saveSupabaseCredentials()` / `clearSupabaseCredentials()` | write / delete those two meta keys |
| `getSupabaseClient()` | `createClient(url, anonKey, { auth: { persistSession: false } })` |
| `testSupabaseConnection()` | `GET {url}/auth/v1/health` with `apikey` + `Authorization: Bearer` headers |

There is **no** auth flow, **no** session, **no** storage/avatar upload, **no**
`select`/`upsert`, and **no** sync loop in this module. Its own header comment says:
*"The actual data sync (the outbox flush/retry loop) is a later phase."*

Also relevant: `@supabase/supabase-js` is imported **lazily** (only when this module
is evaluated), and its only UI consumer is the `DataManagementSettings` dynamic
import, so removing it is a small bundle win but not a structural one.

---

## 4. The current "SyncEngine"

**There isn't one.** This is the single biggest gap between the brief and the code.

### What exists

| Piece | File | Behaviour |
|---|---|---|
| Outbox queue | `src/lib/sync/outbox.ts` | `enqueueOutbox(table, rowId, op, payload)` appends `{id, table, row_id, op, payload, queued_at}` |
| Mode gate | same file | `enqueueOutbox` **returns early unless** `meta.storageMode === 'supabase'` |
| Storage mode | same file | `getStorageMode()` / `setStorageMode('local' \| 'supabase')` — note these live in `outbox.ts`, not `meta.ts` |
| Pending count | same file | `pendingOutboxCount()` = `db.outbox.count()` |
| Write hooks | `src/lib/repo.ts` (`putRow`, `softDeleteRowById`, `reorder`), `src/features/profile/repo.ts`, `src/features/data-management/repo.ts` | enqueue inside the same Dexie transaction as the write |
| Derived rebuild | `src/features/prs/repo.ts` `rebuildAllBoards()` / `rebuildBoardsForExercises()` → documented as the PR-11 hook for imports **and** a future pull | exists and is tested; nothing calls it after a pull because no pull exists |

### What does **not** exist (assumed by the brief)

| Brief says | Reality |
|---|---|
| push table order / batch size | no `SYNC_TABLES` constant, no batching, no push at all |
| triggers: 2 s debounce, `online`, `focus`, 60 s interval, startup, "Sync now" | none |
| single-flight guard | none |
| `lastPulledAt` cursor usage | the meta key is declared and never used |
| last-write-wins merge on pull | none (no pull) |
| `user_id` rewrite at sign-in | none (no sign-in) |
| post-pull PR rebuild (PR-11) | the rebuild function exists, the hook does not |
| sync status UI (`idle/syncing/error/signed_out`) | none |
| `outbox.payload` consumption | written (`JSON.stringify(row)`) and never read |

**Consequence for Phase 3:** it is a build, not a port. The "keep the existing
triggers and the single-flight guard" instruction has nothing to keep. See
[§12](#12-surprises-flagged-for-josh).

---

## 5. Row mapping (Dexie ↔ server)

**There is no mapping layer, because none is needed.**

`src/lib/db-types.ts` already names every field in `snake_case`, matching the
server column names one-for-one: `id`, `user_id`, `created_at`, `updated_at`,
`deleted_at`, `deleted`, `avatar_url`, `counts_for_prs`, `muscle_group_ids`,
`workout_exercise_id`, `plate_config`, `focus_label`, …

- No `toServerRow`, `fromServerRow`, `toSnake`, `toCamel`, or equivalent exists.
- The only serialisation anywhere is `payload: JSON.stringify(payload)` in
  `enqueueOutbox`.
- Per-table special cases the server must accept as-is:
  - `equipment.gym_ids: string[]` — plain JSON array.
  - `exercises.muscle_group_ids: string[]` — plain JSON array.
  - `split_days.muscle_group_ids: string[]` — plain JSON array.
  - `sets.plate_config: PlateConfig | null` — JSON object with **string keys**
    (`Record<string, number>`, plate weight → per-side count).
  - `sets.duration_seconds`, `distance`, `speed`, `completed_at`,
    `workouts.ended_at`, `paused_at`, `duration_seconds`, `gym_id`,
    `split_day_id`, `profiles.dob`, `avatar_url` — nullable.
  - `deleted: 0 | 1` — an app-local indexable mirror of `deleted_at`
    (D-18). The brief's table list does not mention it; **it will be sent unless
    explicitly excluded**, so the server table needs a `deleted` column (or the
    push must strip it).
  - `pr_records` is derived and must never be sent (AD-3, I-8).

So Phase 2's "keep the row-mapping functions, rename them to
`toServerRow`/`fromServerRow`" describes code that does not exist. A neutral,
explicit `toServerRow`/`fromServerRow` pair would still be worth adding — it is
where "strip app-only fields like `deleted`" belongs — but it is new code, not a
rename.

---

## 6. Dexie schema and `meta` keys

- **Schema file:** `src/lib/db.ts` (single `PeakHealthDB extends Dexie`, db name `"peakhealth"`, one shared handle `db`).
- **Highest version: `this.version(3)`** — D-27 adds `workout_exercises.superset_id`.
  - v1 = base stores, v2 = indexable `deleted` flag back-fill, v3 = `superset_id`.
  - Phase 2's migration therefore becomes **`version(4)`**.
- **Row types:** `src/lib/db-types.ts`. **No**. Components must not import `db` (AD-4).

### `meta` keys actually in use

| Key | Written by | Read by |
|---|---|---|
| `seeded` | `lib/seed.ts` | `isSeeded()` |
| `schemaVersion` | `lib/seed.ts` (`LOCAL_SCHEMA_VERSION = "2"`) | listed in docs; not read in code |
| `storageMode` | `lib/sync/outbox.ts` `setStorageMode` | `getStorageMode` |
| `navOrientationPinned` | `META_KEYS` | `AppShell.tsx` |
| `lastSettingsSection` | `SettingsSection.tsx` | `SettingsSection.tsx` |
| `lastPulledAt` | — | — (declared in `META_KEYS`, unused) |
| `supabaseUrl`, `supabaseAnonKey` | `lib/sync/supabase.ts` | same module (**not** in `META_KEYS`) |

`META_KEYS` (`src/lib/meta.ts`) is the shared registry for the four app keys; the
two Supabase keys bypass it as raw strings in `supabase.ts`.

### Synced tables as the app defines them

`src/lib/db.ts` exports `SYNCED_TABLE_NAMES` (used by the v2 migration):

```
profiles, gyms, equipment, muscle_groups, set_types, plates,
exercises, splits, split_days, workouts, workout_exercises, sets, body_weights
```

`src/features/data-management/repo.ts` has a second, near-identical list
`IMPORT_TABLES` in a slightly different order. `db.outbox`, `db.meta` and
`db.pr_records` are deliberately excluded.

---

## 7. Settings, Data Management, auth and avatar UI

### Screens

| Screen | File | Notes |
|---|---|---|
| Settings page | `src/app/settings/page.tsx` | ten collapsible `SettingsSection` cards, in brief order: Profile, Appearance, Exercise Library, Splits, Gym Locations, Equipment, Plates, Muscle Groups, Rep Types, **Data Management** |
| Data Management | `src/features/data-management/components/DataManagementSettings.tsx` | Export (JSON/CSV), **Cloud sync (Supabase)** section, Import (dry-run + merge/replace), Delete all data |
| Profile | `src/features/profile/components/ProfileSettings.tsx` | username, DOB, gender, avatar file input, and an "Account" panel saying local-only mode |
| Section shell | `src/components/ui/SettingsSection.tsx` | Radix collapsible; remembers the last opened id via `meta.lastSettingsSection` |

The "Cloud sync (Supabase)" block is where sync settings live today: Project URL
input, anon-key input, **Save & connect**, **Test connection**, **Disconnect**,
and a green "Connected to {url}" line. Its own copy admits the gap:
*"Cloud sync is on. (Syncing data itself ships in a later update.)"*

### Auth UI

**None.** There is no sign-in, sign-up, email-confirmation, password-reset or
session UI anywhere in `src/`. `ProfileSettings` has a static panel that says
sign-in "appears here once Supabase sync is enabled", which is copy only.

### Avatar

| Concern | File | Behaviour |
|---|---|---|
| Resize | `src/lib/image.ts` | `resizeImageToDataUrl(file)` — cover-crop to a square, **256 px**, `canvas.toDataURL("image/png")` |
| Store | `src/features/profile/repo.ts` `updateProfile` | writes `profiles.avatar_url` as a data URL, bumps `updated_at`, enqueues outbox |
| Display | `src/components/ui/Avatar.tsx` | `<img src={src}>` when `src` is non-null, else a letter |
| Also displayed | `src/components/layout/SideNav.tsx` | avatar + username pinned bottom of the rail |
| Large display | `ProfileSettings.tsx` | 64 px preview + "Remove avatar" |

No upload, no `server:` prefix, no `avatarVersion`, no object-URL caching, no
revocation. Phase 4's "resize to max 512 px if the code already resizes" applies
to an existing **256 px** resize.

---

## 8. Navigation, routes and reusable UI

### Navigation

| File | Role |
|---|---|
| `src/components/layout/nav-items.ts` | `NAV_ITEMS` (Dashboard `/`, History `/history/`, Coach `/coach/` marked `requiresServer`, Analytics `/analytics/`, Settings `/settings/`) + `visibleNavItems(signedIn)` + `isActiveRoute()` (trailing-slash aware) |
| `src/components/layout/SideNav.tsx` | collapsible left rail ≥768 px; logo, items, `ActiveWorkoutPill`, collapse button, avatar+username footer |
| `src/components/layout/BottomBar.tsx` | fixed bottom bar; four items (five while Coach is shown) each `flex-1 min-h-12`; `ActiveWorkoutPill` under the row |
| `src/components/layout/AppShell.tsx` | chooses rail vs bar from `meta.navOrientationPinned` + `profile.nav_orientation` + a 768 px media query; top logo bar on mobile |
| `src/components/layout/ActiveWorkoutPill.tsx` | "live workout" shortcut, shown only when one is active/paused |

**BottomBar has no overflow pattern.** It maps `visibleNavItems()` into a single
non-scrolling `flex` row of four equal items, or five while Coach is shown.
There is no "More" menu, no horizontal scroll, no wrapping. Josh reviewed the
five-item row on a phone at ~390 px and kept it, with Coach in the middle; the
brief's "stop and ask" case (§12) is settled. Coach only appears while this
device is signed in — without a connection the tab could only show its
not-connected state.

### Routes (static export, `trailingSlash: true`)

```
/                     dashboard
/history/             history list
/history/view/        single workout detail
/analytics/           analytics
/settings/            settings
/workout/start/       start a workout
/workout/live/        live workout
/workout/summary/     post-workout summary
/_not-found
```

`/coach` does not exist. The files live at `src/app/<route>/page.tsx`, each a
thin client page; feature UI is in `src/features/<name>/components/`.

### Reusable UI (`src/components/ui/`)

`Avatar`, `Button` (variant/size, incl. `ghost`, `secondary`, `danger`), `Card`,
`ChartFrame`, `Chip`, `Collapsible`, `DataTable`, `DateBlock`, `EmptyState`,
`FeaturedCard`, `FilterSelect`, `IconTile`, `Input` (+ `Field`), `ListRow`, `Logo`,
`MultiSelect`, `MuscleDistributionBar`, `NameListEditor`, `NotesSheet`,
`SearchableSelect`, `SegmentedControl`, `Select`, `SettingsSection`, `Sheet`
(+ `ConfirmSheet`), `Skeleton`, `Sparkline`, `StatTile`, `Switch`, `Toast`
(`useToast`, tones `default | pr | error`), `ViewToggle`.

Patterns to reuse for new screens: `Card` + `EmptyState` for empty states,
`Sheet`/`ConfirmSheet` for every dialog, `Field`+`Input` for forms,
`useLiveQuery` for reads, `useToast()` for feedback, `SegmentedControl`/`Tabs`
for mode switching. Design tokens only (no hard-coded colours) — `styles/tokens.css`
+ `globals.css`.

---

## 9. `netlify.toml` headers

One CSP applies to `/*`:

```
default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none';
form-action 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://*.supabase.co; font-src 'self' data:;
connect-src 'self' https://*.supabase.co wss://*.supabase.co;
worker-src 'self'; manifest-src 'self'; upgrade-insecure-requests
```

- **`connect-src` today:** `'self' https://*.supabase.co wss://*.supabase.co`.
- **`img-src` today also allows `https://*.supabase.co`** — the brief only names
  `connect-src`, so this needs a decision (server avatars are fetched as blobs
  and shown via `blob:`, which is already allowed).
- Other headers: `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`,
  `X-Frame-Options: DENY`, `Strict-Transport-Security` (2 y, subdomains, preload).
- Per-path: `/sw.js` revalidate, `/manifest.webmanifest` 1 h, `/_next/static/*`
  immutable.
- `script-src` keeps `'unsafe-inline'` on purpose (documented Phase 9 note).

---

## 10. Test setup

| Layer | Tooling |
|---|---|
| Unit / integration | **Vitest 5**, `environment: jsdom`, `include: src/**/*.{test,spec}.{ts,tsx}`, `isolate: true`, `setupFiles: src/test/setup.ts`, alias `@ → ./src` |
| IndexedDB | `fake-indexeddb/auto` imported once in `src/test/setup.ts`; Dexie runs for real against it |
| E2E | **Playwright 1.64**, one project `chromium-mobile`, 390×844, `workers: 1`, `testDir: e2e`, webServer = `node scripts/serve-out.mjs` on :4173 against the **built** `out/`; `npm run test:e2e` builds first |
| E2E specs | `e2e/workout.spec.ts` — 6 tests: full flow, picker filters, set row layout, exercise history sheet, supersets, reload persistence |

**How fetch is mocked: it is not.** There is no `vi.fn`, `vi.mock`,
`vi.stubGlobal`, or `global.fetch` anywhere in `src/`. Nothing in the app makes a
network call today except `testSupabaseConnection` (which is only exercised
indirectly, never in a test).

**How Dexie is "mocked": it is not** — tests delete and reopen the real Dexie
instance against `fake-indexeddb` (`await db.delete(); await db.open();`), then
call `ensureSeeded()`. That is the pattern new sync tests should follow.

**No component-test harness exists.** `@testing-library/react` (or any renderer)
is not installed, and there is no `.tsx` test file in the repo. Phase 4/5 ask for
"component tests" and "a test per state with a mocked client", which needs a new
devDependency — see [§12](#12-surprises-flagged-for-josh).

### Current results (baseline, this machine)

```
node -v      → v24.22.1        (npm 11.19.1)
.nvmrc       → does not exist
engines      → no `engines` field in package.json
netlify      → NODE_VERSION = "24"
README       → "Node 24 LTS"

npm test     → 36 test files passed (36) · 363 tests passed (363) · 35.38 s   exit 0
npm run build→ Compiled successfully; 12 static pages generated;
               service worker written to out/sw.js; 80 URLs precached, 2.51 MB   exit 0
```

`npm ci` also reports **16 vulnerabilities (9 moderate, 6 high, 1 critical)** from
transitive tooling (`undici`, `zod` under `@serwist/*`). Out of scope for the v3
brief, but the repo has a stated zero-high/critical goal (D-6), so it is recorded
here rather than silently ignored.

---

## 11. Synced-table list: brief vs app

| Brief §2.3 order | App `SYNCED_TABLE_NAMES` (`src/lib/db.ts`) | Match? |
|---|---|---|
| profiles | profiles | ✅ |
| gyms | gyms | ✅ |
| muscle_groups | equipment | ⚠️ order |
| set_types | muscle_groups | ⚠️ order |
| plates | set_types | ⚠️ order |
| equipment | plates | ⚠️ order |
| exercises | exercises | ✅ |
| splits | splits | ✅ |
| split_days | split_days | ✅ |
| workouts | workouts | ✅ |
| workout_exercises | workout_exercises | ✅ |
| sets | sets | ✅ |
| body_weights | body_weights | ✅ |

**Same 13 tables, no missing or extra table.** The only difference is the relative
order of the four leaf lookups (`equipment`, `muscle_groups`, `set_types`,
`plates`). None of those four has a foreign key to another synced table — they
reference nothing (`equipment` carries `gym_ids` as a plain array, which is not a
FK in this schema), so either order satisfies the foreign-key requirement. The
brief's order should still be adopted in `SYNC_TABLES` so the app and the server
agree.

Two fields the brief's table list does not account for:

1. **`deleted`** — every synced row carries it (D-18). Either the server columns
   include it or the push strips it.
2. **`plate_config`** (`sets`) — a JSON object with string keys.

---

## 12. Surprises flagged for Josh

These are the places where the brief and the repo disagree. Each one is a
question, not a decision.

1. **There is no SyncEngine, and no sync at all.** Phase 0 asks me to "describe
   the current SyncEngine"; Phase 3 says "keep the existing triggers … and the
   single-flight guard". Neither exists — the app has an outbox queue, a mode
   flag, and nothing that drains it. Phase 3 becomes a from-scratch build
   (outbox → push/pull → LWW → PR rebuild → status), roughly the largest single
   phase, not a port.
2. **There is no auth or session layer.** No sign-in/out, no token storage, no
   `meta.authToken`/`authUser`. Phase 4 builds the whole connection flow new.
3. **There are no row-mapping functions.** Rows are already snake_case and
   identity-shaped, so `toServerRow`/`fromServerRow` are new helpers, not
   renames. Related: the `deleted` flag needs a rule.
4. **Nothing to archive or strip in two places the brief names:** there is no
   `supabase/` SQL directory in this repo, and no `.env.example` (`.env*` is
   git-ignored and no example file was ever committed).
5. **Node version conflict:** the brief pins Node 22 via nvm; the repo is Node 24
   (README, `netlify.toml` `NODE_VERSION = "24"`), has no `.nvmrc` and no
   `engines`. `npm ci && npm test && npm run build` all pass on 24.22.1 here.
6. **No component-test harness** (`@testing-library/react` absent, zero `.tsx`
   tests), but Phases 4 and 5 require component tests. That means a new
   dependency, which the standing rules say to ask about first.
7. **BottomBar has no overflow pattern**, and Phase 5 adds a fifth nav item to a
   four-item `flex` row. The brief says stop and ask.
8. **`img-src` still allows `https://*.supabase.co`**; Phase 6 only mentions
   `connect-src`. Left alone or cleaned up?
9. **Branch name:** the brief says `v3-app`; this repo's branch is
   `peakHEALTHv3` (created on request).
10. **`deleted` / `plate_config` columns** are not in the brief's table list but
    will be sent in every push row unless excluded.

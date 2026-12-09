# System Design

> **Provenance (D-1).** This document was authored from the build brief's own
> content (§5 data model, §9 PR algorithm, §10 import/export rules, §11 design
> system, §12 security requirements). It is **derived**, not an external source
> of truth, and introduces no scope beyond the brief. Where the brief was silent,
> the decision is recorded in `DECISIONS.md` and cross-referenced here.

---

## 1. Architecture

### 1.1 The single read path (AD-1)

The UI **always** reads and writes Dexie. No component ever calls the home
server API. That gives one code path covering offline mode, local-only mode and
server mode, and it means the app is fully functional with no server configured.

```
  Component
     │  (never imports `db` — AD-4)
     ▼
  features/<x>/repo.ts ──────────► Dexie (IndexedDB)  ◄── useLiveQuery (reads)
     │                                   │
     │ enqueueOutbox(...)                │  (AD-2)
     ▼                                   ▼
  outbox table ──► SyncEngine ──► serverClient ──► home server API
                          ▲                        (Section 2 contract)
                          └── pull(cursor) ──► Dexie
```

Storage modes are `'local'` and `'server'` (`meta.storageMode`). Sync runs only
in `'server'` mode with a token; local mode never queues anything.

### 1.2 Invariants

| # | Invariant | Enforced by |
|---|---|---|
| I-1 | Every synced row has `id` (client UUID), `user_id`, `created_at`, `updated_at`, `deleted_at` | `lib/row.ts` `newRow()` |
| I-2 | Deletes are soft: set `deleted_at`, never hard-delete a synced row | `lib/row.ts` `softDeleteRow()` |
| I-3 | Every read filters `deleted_at === null` | feature repos |
| I-4 | At most one workout is `active`/`paused` (§8.3) | `workout/repo.ts` |
| I-5 | At most one split is `is_active` per user | `splits/repo.ts` + partial unique index |
| I-6 | Weights are stored in **lbs**; conversion is display-only (AD-7) | `lib/units.ts` |
| I-7 | Timestamps are ISO UTC; calendar math is local (AD-8) | `lib/dates.ts` |
| I-8 | Derived data (PRs, aggregates) is never synced (AD-3) | `pr_records` has no outbox entry |

### 1.3 Why the timer is derived (§7.3, AD-8)

`elapsed = (paused_at ?? now) − started_at − paused_total_seconds`

Nothing is written per tick, so an app kill, a crash or a backgrounded tab
cannot corrupt the elapsed time — reopening recomputes it from stored
timestamps. `features/workout/logic/timer.ts` is pure and unit-tested;
`timer.test.ts` asserts the paused, resumed and app-kill cases.

---

## 2. Directory layout (as built)

```
/src
  /app                        routes only (thin composition)
    layout.tsx  page.tsx  manifest.ts  sw.ts
    /workout/{start,live,summary}
    /history  /history/view
    /analytics  /settings
  /components
    /ui                       Button Card Skeleton EmptyState … (Radix wrappers)
    /layout                   AppShell SideNav BottomBar ActiveWorkoutPill
                              ThemeProvider AppBootstrap AppSplash
  /features/<name>
    components/  logic/  repo.ts  types.ts  index.ts
  /lib
    db.ts db-types.ts row.ts seed.ts meta.ts
    units.ts dates.ts sort.ts ids.ts cn.ts
    use-now.ts use-media-query.ts use-local-storage-flag.ts
    sync/outbox.ts
  /styles
    globals.css tokens.css
```

**AD-10:** cross-feature imports go only through `features/<name>/index.ts`.
Entity row types are owned by `lib/db-types.ts` (the schema module) and
re-exported from each feature's `types.ts`, so there is no duplication and no
circular import between a feature and the database.

---

## 3. Local schema — Dexie (AD-1, §5)

`lib/db.ts` owns the versioned schema. Migrations are additive: a shipped
version is never edited; a new `this.version(n)` block is added instead.

### 3.1 v1 stores and indexes

| Table | Indexes |
|---|---|
| `profiles` | `id, user_id, deleted_at` |
| `gyms` | `id, user_id, name, deleted_at` |
| `equipment` | `id, user_id, name, *gym_ids, deleted_at` |
| `muscle_groups` | `id, user_id, name, deleted_at` |
| `set_types` | `id, user_id, name, sort_order, deleted_at` |
| `plates` | `id, user_id, weight, deleted_at` |
| `exercises` | `id, user_id, name, type, equipment_id, *muscle_group_ids, deleted_at` |
| `splits` | `id, user_id, name, is_active, deleted_at` |
| `split_days` | `id, user_id, split_id, position, deleted_at` |
| `workouts` | `id, user_id, status, started_at, gym_id, split_day_id, deleted_at` |
| `workout_exercises` | `id, user_id, workout_id, exercise_id, position, deleted_at` |
| `sets` | `id, user_id, workout_exercise_id, position, set_type_id, deleted_at` |
| `body_weights` | `id, user_id, measured_at, deleted_at` |
| `pr_records` | `id, exercise_id, scope, set_id, last_matched_set_id, retired_at` |
| `outbox` | `id, table, row_id, queued_at` |
| `meta` | `key` (primary key) |

`*gym_ids` and `*muscle_group_ids` are Dexie multi-entry indexes, which is what
makes "equipment available at this gym" (`gym_ids` empty **or** contains the
gym) and "exercises for these muscle groups" cheap.

**Why `deleted_at` is not indexed:** IndexedDB cannot index `null`, so a
`deleted_at` index would exclude every live row. Soft-delete filtering uses a
`filter()` predicate instead, which is correct and fast at this data size.

### 3.2 Seed data (§5)

`lib/seed.ts`, guarded by the `meta.seeded` flag, is idempotent and runs before
the first render (`AppBootstrap`). It creates exactly:

- 4 set types: Warm-up (no PR), Working Set (PR), Drop Set (PR), Cool-down (no PR)
- 11 muscle groups: Back, Biceps, Calves, Chest, Core, Forearms, Glutes,
  Hamstrings, Quads, Shoulders, Triceps
- 8 equipment types, all with `gym_ids: []` ("available at all gyms")
- 6 lbs plates: 45, 35, 25, 10, 5, 2.5
- 1 gym: "Home Gym"
- 1 profile: `weight_unit=lbs`, `theme_mode=system`, `accent=indigo`,
  `nav_orientation=bottom`, `user_id='local'`

Nothing else. `seed.test.ts` asserts each of these, that a second run is a
no-op, and that `resetLocalData()` wipes user data and re-seeds the library.

### 3.3 `meta` keys

| Key | Meaning |
|---|---|
| `seeded` | `'1'` once the library has been seeded |
| `schemaVersion` | Local schema version, shown in Data Management |
| `storageMode` | `'local'` (default) or `'server'` |
| `serverUrl` | The home server address the user typed in Settings |
| `authToken` | Bearer token from a successful sign-in (180-day sliding) |
| `authUser` | JSON `{id, username, displayName}` of the signed-in user |
| `pullCursor` | Opaque integer cursor for the next pull page (`'0'` first) |
| `syncIssues` | JSON array of rejected rows (`{table, id, reason, at}`, last 50) |
| `lastSyncAt` | ISO timestamp of the last successful sync |
| `needsServerSetup` | `'1'` until the user sets up a server connection (§7.9) |
| `navOrientationPinned` | `'1'` once the user picks a nav orientation (§6) |
| `lastSettingsSection` | Last Settings accordion opened (§7.9) |
| `lastPulledAt` | **Legacy only:** deleted by the v4 upgrade, never written again |

---

## 4. Outbox and the push path (AD-2)

`lib/sync/outbox.ts` queues `{ id, table, row_id, op, payload, queued_at }` for
every local write.

**Local-only mode queues nothing.** There is no remote to converge with, and an
unbounded outbox would grow forever on a device that never syncs. Switching
local → server performs an explicit bulk upload instead, which is exactly what
§7.9 describes ("Upload local data to the server"). `enqueueOutbox` therefore
returns early unless `meta.storageMode === 'server'`.

The flush loop sends batches of at most 200 changes via `serverClient.push()`,
grouped in `SYNC_TABLES` order (foreign-key order), and deletes an outbox row
only when the server lists its id under `accepted`, `stale` or `rejected`.
Anything unlisted stays for the next run. A `stale` row is not retried — the
next pull brings the newer row. A `rejected` row is appended to
`meta.syncIssues` (last 50) with its reason and is not retried either.

---

## 5. Design tokens (brief §11 — "Iron Ledger")

`styles/tokens.css` defines every color as a CSS custom property; `globals.css`
maps them into Tailwind via `@theme inline`. **No component hard-codes a color**
(brief §11), which is what lets the accent setting re-theme the app — including
charts — by changing one attribute on `<html>`.

| Token group | Variables |
|---|---|
| Surfaces | `--bg`, `--card`, `--raised`, `--hairline` |
| Text | `--fg`, `--muted`, `--danger`, `--success` |
| Accent | `--accent`, `--accent-fg`, `--accent-soft`, `--accent-ring` |
| Charts | `--chart-1` … `--chart-6` |

- Dark surfaces: `#0B0D10` / `#12151A` / `#1A1F26`. Light: `#F6F7F9` / `#FFFFFF` / `#EEF1F4`.
- Radius is 14px (`--radius-card`).
- `--accent-soft` and `--accent-ring` are derived with `color-mix()`, which is
  available in every browser the app targets (Chrome 111+, Firefox 113+,
  Safari 16.2+). The six chart colors are explicit per accent so no relative
  color syntax is needed.
- Amber and orange take a **dark** `--accent-fg`, because white on those hues
  fails WCAG AA. All eight presets were chosen so `--accent-fg` on `--accent`
  clears AA.
- Numbers use `font-variant-numeric: tabular-nums` (the `.tnum` utility) so
  columns of weights align.

---

## 6. Home server API

The server is specified separately in `docs/v3/API_CONTRACT.md` — the build
brief's Section 2, verbatim. The app must match that contract exactly and must
never invent an endpoint or field; if a feature needs something the contract does
not provide, stop and ask.

The app never reaches a database directly. Every server call goes through
`lib/sync/serverClient.ts`: `health`, `login`, `logout`, `me`, `push`, `pull`,
`uploadAvatar`, `getAvatar`, `deleteAvatar`, `askCoach` and `coachMessages`. The
base URL is whatever the user types in Settings (`meta.serverUrl`, trailing
slashes trimmed), requests use `credentials: 'omit'`, and a Bearer token is sent
when signed in.

The previous cloud-server schema, RLS and storage-bucket design is archived at
`docs/archive/legacy-cloud-server-design.md` for reference only. It is no longer
the spec, and no code path implements it.

## 7. Sync engine (AD-2)

Location: `src/lib/sync/useSync.ts` and `src/lib/sync/outbox.ts`. Sync runs only
when `meta.storageMode === 'server'` **and** `meta.authToken` exists.

**Triggers (unchanged).** 2 s debounce after a write, when the app comes online,
on window focus, every 60 s, at startup, and the "Sync now" action. A
single-flight guard allows only one run at a time.

**Push.** Group the outbox by table in `SYNC_TABLES` order, map with
`toServerRow`, send batches of ≤ 200 via `serverClient.push()`, then remove the
outbox rows whose ids the response lists in `accepted`, `stale` or `rejected`.
`s t a l e` rows are not retried; the next pull brings the newer row. Rejected
rows go to `meta.syncIssues` as `{table, id, reason, at}` (last 50).

**Pull.** Loop `serverClient.pull({ cursor, limit: 500 })` until
`hasMore === false`, apply each page with the last-write-wins merge on
`updated_at` (newer incoming wins; ties accepted), rebuild the PR boards for
affected exercises (PR-11), and only then save
`meta.pullCursor = String(nextCursor)`. `nextCursor` is opaque: it is never
computed from timestamps. Pages include soft-deleted rows, so deletes propagate.

**Conflict rule.** Last write wins, per row, compared on `updated_at`.

**Deletes.** Soft (`deleted_at`). All reads filter `deleted_at IS NULL`. A purge
job hard-deletes local rows that have been soft-deleted for more than 30 days
**and** have already been pushed.

**Derived data is never synced** (AD-3). `pr_records` is local-only.

**`user_id` rewrite.** Local rows carry `user_id = 'local'`. Signing in rewrites
them to the server user id inside one transaction and enqueues every synced row
for the bulk upload (§7.9). If the device holds rows from a different account,
the user is asked first and cancelling signs out without touching any data.

**Failure handling.** `unauthorized` clears `authToken` (keeping `authUser` and
all local data), sets the status to `signed_out` and never deletes data.
`offline`, `timeout` and `server` keep the outbox and retry on the next
trigger; the 60 s tick updates status only and never raises a toast.

---

## 8. PR engine (brief §9)

Location: `src/features/prs/logic/buildBoard.ts` — pure, no React, no DB, fully
unit-tested.

### 8.1 Qualifying sets

A set qualifies only when **all** hold:

- `completed === true`
- the exercise `type === 'weight'`
- `reps >= 1`
- the set's type has `counts_for_prs === true`

Seeded: Warm-up `false`, Working Set `true`, Drop Set `true`, Cool-down `false`,
all user-toggleable in Rep Types.

**Ordering (PR-9):** workout `started_at`, then `workout_exercises.position`,
then `sets.position`. A later set can therefore retire a record created earlier
in the same workout.

**Scopes (AD-11, PR-1):** each exercise has an **Overall** board plus **one
board per gym**. Both run the same algorithm over a filtered set list. A workout
with no gym, or with an "Other" free-text gym, counts toward **Overall only**.

### 8.2 The Weight PR rule, and why 105×6 is not one

PR-5 defines a Weight PR as a record whose weight is higher than **every weight
currently on the board**:

```
isWeightPR := active.length == 0 || s.weight > max(active.weight)
```

Note **strictly greater than the current maximum**, evaluated against the board
as it stands *at the moment the set is processed* — not against the historical
maximum, and not against the set's own weight.

This is what makes required test #5 behave as specified:

| Step | Set | Active board after | Label |
|---|---|---|---|
| 1 | 100×5 | `100×5` | Weight PR + Rep PR (PR-8) |
| 2 | 105×1 | `100×5`, `105×1` | Weight PR + Rep PR (`105 > 100`) |
| 3 | 105×6 | `105×6` | **Rep PR only** |

At step 3, `105×1` is already active, so `max(active.weight) == 105` and
`105 > 105` is false. The set is still a PR — it is not dominated — so it gets
the Rep PR label, and it retires both records it dominates.

The rule is deliberately about the *current* board rather than a stored
"heaviest ever" counter: a rebuild from history must produce byte-identical
boards, and a counter would depend on processing order in a way the pure
function could not reproduce.

### 8.3 Algorithm

```
dominates(A, B) := A.weight >= B.weight && A.reps >= B.reps

for s in orderedQualifyingSets(exercise, scope):
  active = records.filter(r => !r.retired_at)
  exact  = active.find(r => r.weight == s.weight && r.reps == s.reps)
  if exact:                                        # PR-7
      exact.last_matched_set_id = s.id
      exact.last_matched_at     = s.date
      continue
  if active.some(r => dominates(r, s)): continue   # PR-2 (beats or equals)
  isWeightPR = active.length == 0 || s.weight > max(active.weight)  # PR-5/8
  rec = newRecord(s, isWeightPR)                   # PR-3/4
  for r in active where dominates(s, r):           # PR-6
      r.retired_at = s.date
      r.replaced_by_id = rec.id
  records.push(rec)

return records        # active records form a Pareto frontier
```

### 8.4 Rebuild triggers (PR-11) and labelling (PR-12)

Rebuild the affected exercise's boards **on every scope** when: a set is edited
or deleted; a workout is added or edited with a past date; a workout's gym or
date changes; a set's type changes; `counts_for_prs` is toggled; an import runs;
or a sync pull touches sets.

Set labels are **never stored on the set**. They are looked up from `pr_records`
by `set_id`, so labels on historical sets update automatically after a rebuild.

A rebuild **replaces** that exercise's `pr_records` wholesale. History is kept:
retired records remain with their original `achieved_at` and their `retired_at`
(PR-13). Every record exposes `achieved_at` (first occurrence) and
`last_matched_at` (most recent occurrence, falling back to `achieved_at`).

### 8.5 Live evaluation (PR-14)

Rebuilding is cheap at this data size, so marking a set complete runs the same
pure function and diffs against the previous board to find the new records for
that set. Unchecking or editing the set rebuilds again, so the badge and toast
always reflect current truth. A set can be labelled `Weight PR`, `Rep PR`, or
both, and each is qualified with `Overall` and/or the gym name.

---

## 9. Import field mappings

All import input is validated with zod. Invalid rows are skipped and reported —
they never crash the import. Each import runs in **one Dexie transaction per
strategy**, and PR boards are rebuilt for every exercise afterwards (PR-11).
Maximum file size 25 MB; notes ≤ 5,000 chars; names ≤ 100 chars (§12.7).

### 9.1 Format detection

| Detected as | Signal |
|---|---|
| Legacy JSON (v1) | top-level `history` **and** `settings`, no `schemaVersion` |
| Export JSON (v2) | top-level `app === "peakhealth"` and `schemaVersion === 2` |
| Legacy CSV (v1) | first line is `BODY WEIGHT HISTORY` |
| Export CSV (v2) | the workout section header contains a `Workout ID` column |

### 9.2 v1 JSON → new tables

| Legacy | New | Rule |
|---|---|---|
| `settings.unit` | `profiles.weight_unit` | direct |
| `settings.darkMode` | `theme_mode` | `true → dark`, `false → light` |
| `settings.theme` | `accent` | by name; not a preset → `indigo` |
| `settings.navigationType` | `nav_orientation` | `"Bottom Bar" → bottom`, else `side` |
| `settings.fontSize` | — | dropped, **reported** |
| `settings.gyms[]` | `gyms` | keep the legacy id |
| `settings.muscleGroups[]` | `muscle_groups` | match case-insensitively, else create |
| `settings.equipmentTypes[]` | `equipment` with `gym_ids: []` | plate settings move to the **exercise** level |
| `settings.plateWeights[]` | `plates` | unit = the legacy unit; merge and dedupe |
| `settings.workoutSplit[]` | one `splits` row "Imported Split" (**active**) + `split_days` in array order | map muscle names to ids |
| `exercises[]` | `exercises` | see below |
| `history[]` | `workouts` | see below |
| `history[].exercises[]` | `workout_exercises` (+`notes`) | `position` = array index |
| `sets[]` | `sets` | see below |
| `weightLogs[]` | `body_weights` | `measured_at = date`, `weight = value` |
| `activeWorkout` when `isCompleted = false` | `workouts` with `status='active'` | after import, prompt **Resume or Discard** |

**Exercises.** `type`: `"Weight Lifting" → weight`, `"Cardio" → cardio`.
Legacy short ids (`c1`, `l1`) are not UUIDs, so a new UUID is generated and an
in-memory `legacyId → newId` map is kept for the sets and history that reference
them (AD-9). `equipment` is matched by name (null if missing).
`plate_calc_enabled` and `bar_weight` (default 0) are inherited from the legacy
equipment type; `plate_mode = 'per_side'`. **Duplicate names
(case-insensitive):** if type, equipment and muscles are all identical, merge and
remap references; otherwise append `" (2)"`. Both cases are reported.

**Workouts.** `id` and `title` are kept; `status='completed'`; `notes` carried.
`focus` maps to `split_day_id` when it matches an imported split day
(case-insensitively), and `focus_label` is always set to `focus` (empty →
`"Custom"`). `gymId` of `""` → `null`; an unknown non-empty `gymId` creates
`"Imported Gym {n}"` and is reported.

**Timing — the important branch.** When `date === startTime`, the row is a live
record: `started_at = startTime`, `duration_seconds = duration`, and
`ended_at = started_at + duration`. When `date !== startTime` the workout was
**back-filled** (`date` is midnight UTC, `startTime` is when it was entered):
the workout day is the `M/D` suffix of the title (regex
`/\s*-\s*\d{1,2}\/\d{1,2}\s*$/`) with the year taken from `date`, falling back
to the UTC date of `date`; `started_at` = 12:00 **local** on that day; and
`duration_seconds = null` (reported). Durations over 4 h or under 5 min are
flagged in the report but kept as-is.

**Sets.** `id` kept, `position` = index. `type` is matched by name:
`"working" → "Working Set"`, `"warmup" → "Warm-up"`, `"drop" → "Drop Set"`,
`"cooldown" → "Cool-down"`; an unknown value creates a set type. Cardio `time`
strings: `"15"` means 15 minutes, `"20:12"` means mm:ss → `duration_seconds`.
`distance`/`speed` of `0` on weight sets become `null`. `completed_at = null`.

### 9.3 v1 CSV → new tables

The file has two sections separated by blank lines, split on the line
`WORKOUT LOG`, each parsed with Papa Parse (`header: true`,
`skipEmptyLines: true`). Quoted notes contain real newlines, so the parser must
handle RFC 4180 multiline fields.

**Body weight section** `Date,Weight,7-Day Average`: date-only.
`measured_at` = 12:00 local + (row index within that date) minutes, preserving
order. The 7-Day Average column is **ignored** (it is recomputed, §10).

**Workout log section**
`Date,Workout Title,Gym,Exercise,Set,Weight,Reps,Time,Distance,Speed,Notes`:

- Group into workouts by `(Date, Workout Title)`; exercise order = first
  appearance.
- `started_at` = 12:00 local on `Date`; `duration_seconds = null`;
  `status='completed'`.
- `focus_label` = the title with a trailing `" - M/D"` stripped; matched to a
  split day by name.
- `Gym` matched by name, else created; empty → `null`.
- `Exercise` matched by name, else created with type `cardio` if any of its rows
  has Time/Distance/Speed > 0, otherwise `weight`; no equipment, no muscles.
  Reported as **"needs review"**.
- `Notes` repeat on every set row → take the first non-empty value per
  (workout, exercise). Literal `\n` becomes a real newline.
- Set type `"Working Set"`; `completed = true`; `position = Set`.

**Absent from v1 CSV** and therefore defaulted: set type, completed flag, start
time, duration, workout notes, split mapping, gym ids. The dry-run preview must
say so.

**Merge-mode dedupe.** Skip a workout when an existing workout has the same local
date and the same title (case-insensitive). Skip a body weight entry with the
same date and the same weight.

### 9.4 v2 export (round-trippable)

**JSON v2:** `{ app, schemaVersion: 2, exportedAt, unit, data: { profiles,
gyms, equipment, muscle_groups, set_types, plates, exercises, splits,
split_days, workouts, workout_exercises, sets, body_weights } }` — no derived
tables, no outbox. Import is an upsert by `id`.

**CSV v2:** same two-section layout. The workout section header is
`Workout ID,Date,Start Time,Duration (s),Workout Title,Focus,Gym,Workout Notes,
Exercise,Exercise Notes,Set,Set Type,Weight,Unit,Reps,Time (s),Distance,Speed,
Completed,PR Labels`; imports group by `Workout ID`.

File names: `peakhealth_history_YYYY-MM-DD.csv`,
`peakhealth_backup_YYYY-MM-DD.json`.

---

## 10. Derived data (AD-3)

Never synced, always computed from sets by pure functions.

| Derived value | Where | Notes |
|---|---|---|
| PR boards / labels | `features/prs/logic/buildBoard.ts` | §8 |
| `flattenSets(workouts, filters)` | `features/analytics/logic` | the single denormalized fact source for every dashboard |
| Muscle distribution | `features/analytics/logic` | volume **and** set count split evenly across the exercise's muscle groups, so shares sum to 100% |
| Volume | `features/analytics/logic` | Σ(weight × reps) over completed weight sets; bodyweight uses added weight; all set types included by default, with a Set Type filter on every dashboard |
| e1RM (Epley) | `features/analytics/logic` | `w × (1 + r/30)` for `r ≤ 12`; sets above 12 reps are excluded |
| Streak | `features/dashboard/logic` | consecutive local days with ≥1 completed workout, counted back from today; if today has none yet, start from yesterday |
| 7-day rolling average | `features/analytics/logic` | first average multiple entries on the same local day into a daily mean, then for each day `d` with data: `mean(daily means in [d−6, d])` |

Workouts with `duration_seconds = null` are excluded from duration metrics and
rendered as `—`.

---

## 11. Security posture

- **No database credentials in the app.** The only secret is the user's Bearer
  token from signing in to their own home server. It is stored in IndexedDB
  (`meta.authToken`), never in `localStorage` and never in a URL.
- **No keys in the client bundle.** The former cloud SDK is gone; the server is
  reached only through `serverClient` with the address the user typed.
- **Server address validation.** `isAllowedServerUrl` accepts `https://…` or
  `http://localhost[:port]` / `http://127.0.0.1[:port]` only. Passwords are never
  stored — only the returned token is.
- **CSP** (`netlify.toml`): `connect-src 'self' https: http://localhost:*
  http://127.0.0.1:*`, because the home server address is configured in
  Settings, not at build time — so **no domain is hard-coded**. `script-src` still
  needs `'unsafe-inline'` for Next's static-export bootstrap; see the note in
  `netlify.toml`.
- **No `dangerouslySetInnerHTML`** anywhere (§12.6). Notes and coach answers
  render as plain text with `whitespace-pre-wrap`.
- `netlify.toml` sets CSP, `nosniff`, `strict-origin-when-cross-origin`,
  `Permissions-Policy` (camera/microphone/geolocation denied),
  `X-Frame-Options: DENY` and HSTS.
- Signing out keeps local data unless the user opts to erase it; signing in to a
  different server never deletes local data automatically.

---

## 12. Testing strategy

| Layer | Tool | Scope |
|---|---|---|
| Pure logic | Vitest | PR engine, plate math, units, dates/streaks, analytics aggregations, import mappers |
| Data layer | Vitest + `fake-indexeddb` + jsdom | repo functions, seed, outbox, schema |
| End-to-end | Playwright, 390×844 viewport | start → log → finish → history → analytics |

Pure functions are unit-tested by construction: `buildBoard`, the plate
calculator, `flattenSets` and the import mappers take plain data and return
plain data, with no React and no database access.





## 13. Coach screen

Route `/coach`, a nav item between History and Analytics. The tab is only
shown while this device is signed in (`useServerConnected()` in
`src/lib/sync/useSync.ts`, which reads `readConnectionStatus()`): without a
connection the screen can only show its not-connected state, so the nav does not
offer it. The route itself stays reachable and shows that state. The whole
feature lives in `src/features/coach/`:

- `logic/conversation.ts` — every user-facing string (`NOT_CONNECTED_MESSAGE`,
  `THINKING_MESSAGE`, the footer note and the failure copy), `buildHistory` (the
  last 3 Q&As, each body trimmed to 2000 characters), `newestDaily` and
  `syncWithin` (the 10 s pre-ask sync wait, `COACH_SYNC_WAIT_MS`).
- `components/CoachScreen.tsx` — gating, fetching `/api/v1/coach/messages` once
  per mounted address, and the ask flow via `serverClient.askCoach()`.
- `components/CoachThread.tsx`, `AskBox.tsx`. (The daily check-in card was removed in planner P0.5.)

States: not connected (points at Settings → Data Management and offers no
composer), asking (spinner, composer disabled), answered, and every mapped API
error (`busy`, `daily_limit`, `coach_unavailable`, `coach_timeout`,
`coach_failed`, `unauthorized`). The footer note is always shown. Answers are
plain text, rendered with `whitespace-pre-wrap`.

The server side of `/api/v1/coach` is specified in `docs/v3/API_CONTRACT.md`.

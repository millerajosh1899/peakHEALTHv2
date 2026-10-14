# Decisions

Every decision that was not fully specified by the build brief, or that
deliberately deviates from it, is recorded here.

---

## D-0 — Toolchain is installed in userspace (no sudo)

**Context.** The build machine had no `node`, `npm`, `git`, `docker`, `gcc` or
`make`, and `sudo` required an interactive password, so `apt` was unavailable.

**Decision.** Node **24.21.0 LTS ("Krypton")** was installed from the official
`nodejs.org` tarball into `~/.local/node-v24.21.0`, with `node`/`npm`/`npx`
symlinked into `~/.local/bin` (already on `PATH` via Ubuntu's default
`~/.profile`). `git` was installed by the user via `apt`.

**Why 24 LTS and not the newest release.** Vitest 5 requires
`node ^22.12 || ^24 || >=26`; Next 16 requires `>=20.9`; the Supabase client
declares `engines.node >= 22`. Node 24 LTS satisfies all three.

**Consequence.** Nothing may require `node-gyp` (there is no compiler). Every
dependency is either pure JS or ships a prebuilt `linux-x64-gnu` binary.

---

## D-1 — `/docs/SYSTEM_DESIGN.md` is authored here, derived from the brief

**Context.** The brief cites `/docs/SYSTEM_DESIGN.md §6` (full DDL),
`§9` (import field mappings) and `§8.2` (PR test 5) as authoritative, but the
file did not exist in the repository or anywhere on the machine.

**Decision.** `SYSTEM_DESIGN.md` is written here, derived **only** from the
brief's own content (§5 data model, §9 PR algorithm, §10 import/export rules,
§12 security requirements). It is explicitly marked as derived so it is never
mistaken for an external source of truth. No new product scope was invented.

---

## D-3 — Legacy v1 sample files are synthesized from the spec

**Context.** Phase 7's acceptance criterion is "both sample files import
cleanly", and §10 says to write Vitest fixtures from `/docs/samples/`. That
directory was empty.

**Decision.** Two spec-faithful v1 fixtures are generated from §10.1 and §10.2
and stored in `/docs/samples/`. They exercise every documented edge case
(legacy short ids like `c1`/`l1`, `date !== startTime` back-filled workouts,
gym ids that don't resolve, duplicate exercise names, cardio `time` strings,
literal `\n` in notes, RFC 4180 multiline quoted fields).

**Limitation.** These prove the mappers handle every documented shape, but they
are not the user's real export. Dropping the real files in later and re-running
the importer tests is a drop-in replacement.

---

## D-5 — Tailwind v4 (CSS-first), TypeScript pinned to 5.9.3, ESLint 9

**Tailwind v4.3.3.** §11 describes tokens as `theme.extend.colors`, which is
Tailwind v3 syntax. Tailwind v4 is CSS-first (`@theme`) and has no
`tailwind.config.js` by default. v4 is used because it satisfies §11's real
requirement better: tokens become genuine CSS custom properties, so switching
the accent is a single attribute change rather than a rebuild of the utility
set. The installed integration is `@tailwindcss/turbopack` (the loader
`create-next-app` selected for Next 16's Turbopack builds), not PostCSS.

**TypeScript 5.9.3, not 7.0.2.** TypeScript 7 (the native-port rewrite) is the
current `latest` tag, but Next 16, `eslint-config-next` and `@serwist/next` all
declare `typescript >= 5.1`, and `typescript-eslint@8` peers
`typescript >=4.8.4 <6.1.0`. 5.9.3 is the newest version all three accept.

---

## D-6 — `eslint-config-next` is replaced by a hand-rolled flat config

**Context.** §12.9 requires `npm audit` to report **no high or critical**
issues. The scaffold's `eslint-config-next@16.4.0` pulls in:

```
eslint-config-next -> @next/eslint-plugin-next -> fast-glob -> micromatch -> braces@3.0.3
```

and `braces` carries an unpatched high-severity advisory
(`GHSA-vfj7-8cjw-p6xm` — stack-exhaustion DoS; vulnerable `<= 3.0.3`,
**`first_patched_version: None`**). `braces@3.0.3` is the newest published
version, so no `overrides` entry can fix it, and `npm audit fix` only proposes
downgrading `eslint-config-next` to 14.2.35, which is not acceptable.

**Decision.** `eslint-config-next` is removed and `eslint.config.mjs` is
composed directly from the same primitives it wraps:
`@eslint/js`, `typescript-eslint@8`, `eslint-plugin-react`,
`eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y`.

**Why this is not a scope change.** The brief requires `npm run lint` to pass;
it never mandates `eslint-config-next`. Result: `npm audit` reports
**0 vulnerabilities**.

**Trade-off.** The `@next/next/*` rules (`no-img-element`,
`no-html-link-for-pages`, …) are lost. `no-img-element` is largely moot here
because the static export sets `images.unoptimized`, so `next/image` provides no
optimization benefit. Re-add `eslint-config-next` once `braces` ships a patch.

---

## D-7 — Theme is applied without an inline script

**Context.** Applying the stored theme before first paint normally uses a
blocking inline `<script>` in `<head>`. §12.6 forbids
`dangerouslySetInnerHTML`, and §12.5 wants a strict `script-src 'self'` CSP, so
an inline script would need a hash in the CSP.

**Decision.** `<html>` is prerendered with the default look
(`data-mode="dark" data-accent="indigo"`), and `ThemeProvider` applies the
stored preference in `useLayoutEffect`, which React runs **before the browser
paints** after hydration. The app also gates content behind the Dexie profile
load, so the preference is applied before any content is visible.

**Trade-off.** A user who has chosen light mode may see one dark frame on a cold
load. This is preferred over weakening the CSP or using a banned API. If it
proves visible on device, the fix is a hashed inline script added to the CSP in
`netlify.toml`.

---

## D-8 — Static export uses `trailingSlash: true`

**Context.** AD-6 requires query-param routes (`/history/view?id=…`) because
`[id]` segments are impossible under static export. But §12.5's headers and
redirects cannot be served by a static export, so `/history/view/` must resolve
without server help.

**Decision.** `trailingSlash: true` makes Next emit `history/view/index.html`,
which Netlify serves for a direct hit on `/history/view/`. A Netlify fallback
covers deep links.

---

## D-9 — PR engine ambiguities resolved

The §9 pseudocode was hand-traced against required tests 1, 4 and 5 and
produces exactly the specified outcomes. Two boundaries were undefined:

1. **The first-ever set on a bodyweight exercise.** PR-8 says the first
   qualifying set is *both* a Weight PR and a Rep PR; PR-10 says bodyweight uses
   added weight (0 if none), acting as reps-only. **Resolution:** follow PR-8 —
   the first qualifying set gets both labels; every later set at 0 added weight
   is reps-only, because `0 > max(active.weight) = 0` is false. Unit test #10
   asserts precisely this boundary.
2. **§8.2's narrative.** It was cited by test 5 but did not exist.
   **Resolution:** authored to match the verified pseudocode, not the reverse.

---

## D-10 — `npm install-scripts` approval for `esbuild`

npm 11.19 blocks lifecycle scripts by default. `esbuild@0.28.2`'s postinstall
was not run and had to be approved via `npm install-scripts approve esbuild`.
Its platform binary (`@esbuild/linux-x64`) installs as an optional dependency
regardless, so esbuild resolved correctly even before approval; the approval
keeps the toolchain consistent with a fresh `npm ci`.

## D-11 — Every write transaction must declare `meta`

**Symptom.** Tapping "Begin workout" failed with:

```
Failed to execute 'objectStore' on 'IDBTransaction': The specified object store
was not found. NotFoundError
```

**Cause.** `lib/repo.ts` opened its write transactions scoped to
`[table, outbox]`, then called `enqueueOutbox`, which reads `meta` to decide
whether syncing is enabled:

```ts
await table.db.transaction("rw", table, table.db.table("outbox"), async () => {
  await table.put(next);
  await enqueueOutbox(tableName, next.id, "put", next);  // reads db.meta!
});
```

IndexedDB forbids touching a store outside the transaction's declared scope, so
that `meta` read threw `NotFoundError`. **This broke every write in the app** —
Settings CRUD, starting a workout, logging a set — not just the button that was
reported. It was invisible until a write was actually attempted.

**Fix.** `meta` is now declared in every write transaction:

- `lib/repo.ts` has a single `writeTransaction()` helper covering
  `[table, outbox, meta]`, so `putRow`, `softDeleteRowById` and `reorder` cannot
  forget it.
- The seven feature repos that open their own multi-table transactions
  (`workout`, `workout/sets`, `gyms`, `muscle-groups`, `set-types`, `splits`)
  each declare `db.meta` explicitly.

`prs/repo.ts` is deliberately unchanged: its transaction touches only
`pr_records` and never enqueues.

**Prevention.** `lib/repo.test.ts` and `features/workout/repo.test.ts` add 12
regression tests. Reverting the fix makes **all 12 fail** with the identical
`NotFoundError`, so the tests are proven to catch this class of bug rather than
merely passing alongside it.

**Lesson.** An optimisation inside a transaction (here, gating the outbox on the
storage mode) silently widened the transaction's required scope. Any function
called from inside a transaction must only touch tables that transaction
declares — and `fake-indexeddb` enforces this exactly like a real browser, which
is why these tests are meaningful.

## D-12 — Import/export is a pure plan plus a thin apply layer

**Context.** §10 asks for v1 and v2 importers and exporters, a dry-run preview, a
merge-vs-replace choice, and a round-trip guarantee. Doing that with functions
that read and write Dexie directly would make the preview either a lie (it would
have to guess) or a second implementation that could drift from the real one.

**Decision.** Every mapper is **pure**: it takes raw parsed input plus a snapshot
of what is already stored, and returns an `ImportPlan` — the exact rows to write,
plus a report. Nothing in `features/data-management/logic/` imports Dexie. A
single `applyPlan(plan, strategy)` in `repo.ts` is the only writer.

Three consequences worth recording:

1. **The dry-run preview is free and cannot lie.** It renders `plan.report`, which
   is the same object the apply step consumes. There is no second code path.
2. **Merge vs replace is decided at apply time, not map time.** The mappers filter
   what they can (merge mode drops rows whose id is already stored, and drops
   child rows whose parent workout was not re-imported), and `applyPlan` performs
   the wipe for `replace`. `replace` means "this file becomes the database"; it is
   a restore, not an addition.
3. **"Both sample files import with zero errors" is a unit test**, not a manual
   check.

**Round-trip.** `roundtrip.test.ts` builds a snapshot, exports it, re-imports it
and deep-compares every table. `repo.test.ts` does the same thing through real
Dexie (`export → resetDatabase → import`), which is what proves the transaction
scope, the verbatim timestamps and the PR rebuild actually work.

## D-13 — v2 CSV is section-based, and PR records are never exported

**Context.** The brief asks for a v2 CSV that round-trips. A flat set-level table
cannot represent the exercise library, gyms or the profile, so a naive CSV would
silently lose data the user cannot tell is missing.

**Decision.** A v2 CSV is one file with `SECTION` marker lines, a header row per
section, and one section per table. Every section repeats `ID`, `User ID`,
`Created At` and `Updated At`, so timestamps survive. Reference columns carry the
human-readable name *and* the id (`Gym` and `Gym ID`), so the file is readable in
a spreadsheet while the importer resolves by id.

Two details that only real data exposed:

- **`Exercise Position` is its own column.** It cannot be derived from `Set`,
  because `Set` is the position *within* an exercise — two exercises in one
  workout would both look like position 0.
- **`Gym Other` is its own column.** A free-text gym name has no row to point at,
  and folding it into the `Gym` display column lost it on import.

**PR records are deliberately not exported.** They are derived from sets (AD-3),
so a backup carrying them risks importing a stale board over a correct one.
`applyPlan` calls `rebuildAllBoards()` after every import (PR-11) and the preview
says so explicitly.

**Rows are written verbatim.** `applyPlan` uses `bulkPut` on the row as given, not
the `putRow` helper, because `putRow` bumps `updated_at`. A restore must reproduce
the original rows, and that is precisely what the round-trip test asserts.

## D-14 — A plan's profile may be partial, and PR rebuilds must be single-pass

Two bugs found by importing the user's real 2.5 MB backup through the UI. Both
were invisible to the pure tests and only appeared against real data and a real
database.

### A partial profile cannot be `put` directly

**Symptom.** `DataError: Failed to execute 'put' on 'IDBObjectStore': Evaluating
the object store's key path did not yield a value.`

**Cause.** Every plan row carries an `id` because the mappers build them with
`newRow()` — except one. A **v1** export has no profile row at all, only a few
settings, so `mapV1Settings` returns
`{ weight_unit, theme_mode, accent, nav_orientation }` with no `id`.
`applyPlan` passed that straight to `db.profiles.put()`, and IndexedDB refuses a
row whose key path yields nothing.

**Fix.** `resolveProfileRow()` in `data-management/repo.ts` distinguishes a whole
row (has `id`, `created_at`, `updated_at`) from a partial one:

- a whole row with no stored profile is restored **verbatim**, which is what keeps
  the v2 round-trip byte-identical;
- a partial row is merged onto the stored profile, or onto
  `DEFAULT_PROFILE_FIELDS` from `lib/seed.ts` when there is none.

`profiles` holds a single row, so an incoming row keeps the **stored** row's
identity rather than adding a second. `DEFAULT_PROFILE_FIELDS` is now exported and
shared with the seed, so a fresh install and a v1 import cannot disagree about the
defaults.

**Prevention.** `data-management/repo.test.ts` applies the **real** v1 sample file
through Dexie and asserts the profile ends up with an `id`, plus a synthetic test
that imports the same partial settings twice and asserts `profiles.count() === 1`.
Reverting the fix makes **both fail** with the identical `DataError`.

### `rebuildAllBoards` was quadratic

**Symptom.** Applying the real backup took **38 seconds** (measured, `fake-indexeddb`).

**Cause.** `rebuildAllBoards` looped over `rebuildBoardsForExercise`, and each call
re-read `workout_exercises`, `workouts`, `set_types` **and all sets** to build its
own lookups. With 228 exercises and 8,296 sets that is 228 × 8,296 ≈ 1.9 M row
scans, plus 228 separate transactions.

**Fix.** `rebuildAllBoards` now reads each table once, groups sets by exercise in a
single pass over `sets`, builds every board in memory, and writes them in one
transaction. The fact-building logic moved into a shared `toFacts()` helper so
there is still exactly one definition of "which sets qualify" (PR-9).

**Result.** 38,401 ms → **875 ms**, a 44× improvement, with the PR engine's own
tests unchanged and passing.

**Lesson.** A per-entity helper that reloads shared context is fine for one entity
and quadratic for all of them. When a function is named `…All`, it must read
shared data once. The pure tests could not catch either bug: one needed a real
v1 file, the other needed enough rows for the complexity to show.

## D-15 — A plan must be self-contained, and a merge must not rebuild history

Two more bugs, both reported by the user as "Replace didn't replace — it merged",
and both only reproducible with a real file against a real, non-empty database.

### A replace plan referenced rows it did not contain

**Cause.** The v1 mappers resolve entities by **name** and adopt a stored row's id
when one matches, omitting that row from the plan. `applyPlan` then clears the
tables before writing, deleting the very rows the plan depended on.

Measured with the real 2.5 MB backup, applying it twice with `replace`:

| | gyms | muscle groups | equipment | rep types | exercises |
|---|---|---|---|---|---|
| before | 3 | 14 | 11 | **0** | 228 |
| after 2nd replace | **0** | 11 | 8 | 1 | 220 |

Zero rep types while 8,296 sets referenced them; zero gyms while 182 workouts
referenced them. The result was a mixture of surviving and deleted rows, which
reads exactly like "it merged instead of replacing".

**Fix.** `planImport` passes `emptyExisting()` to the mapper when the strategy is
`replace`:

```ts
const reusePool = strategy === "replace" ? emptyExisting() : existing;
```

Nothing on disk can be reused when the disk is about to be emptied, so the plan
becomes self-contained **by construction** rather than by remembering to include
reused rows at each of the six `ensureX` call sites. `merge` keeps its pool, so
its name-based dedupe is unchanged.

**Prevention.** `replace.test.ts` asserts the invariant directly — every
`gym_id`, `equipment_id`, `muscle_group_id`, `set_type_id`, `exercise_id`,
`split_id`, `workout_id` and `workout_exercise_id` in a plan resolves to a row the
same plan writes — plus that two consecutive replaces of the real file produce
identical table counts and leave no dangling reference.

### A merge import doubled the entire history

**Cause.** A v1 workout keeps its legacy id (so a re-import overwrites it), but its
exercise links and sets are built with `newRow()` and therefore get **fresh UUIDs
every import**. The second merge import re-created all 1,993 links and 8,296 sets
under new ids while the old ones stayed put, silently doubling the history. It also
made the PR rebuild crawl, since the board builder's cost is superlinear in the
number of sets for an exercise — the test went from a 120 s timeout to **2.2 s**
once the duplication stopped.

**Fix.** `importV1Json` now takes the strategy and, in `merge`, skips history whose
`(local day, title)` is already stored — the same rule `v1-csv-workouts.ts` already
applied (§10.2), and the one `mapV1History` can compute for free because it has
already derived `started_at`. Links and sets belonging to a skipped workout go with
it, and the counts are recomputed.

**Lesson.** The two importers disagreed about merge idempotency: CSV matched on
(day, title), JSON relied on id overwrite — which only works when the child rows
also have stable ids, and they don't. When two code paths implement the same rule,
the rule needs one home. A merge that *overwrites* is not the same as a merge that
*skips*, and only one of them survives a re-import.

### Also: the plan and the strategy must travel together

The UI built the plan when the file was chosen but applied it with whatever the
strategy dropdown said at confirm time. A `merge` plan has already had duplicates
filtered out, so applying it as `replace` would clear the database and write only
the remainder. `Pending` now carries its own `strategy`, the confirm button uses
that, and changing the dropdown rebuilds the preview so the counts shown are always
the counts that will be written.

## D-16 — Navigation performance: measure, then fix the shape of the work

**Context.** Analytics took over 2 s to open on the real 8,296-set backup, and the
other routes felt slow too. Measured with a probe that imports the real file into
`fake-indexeddb`, before any change:

| step | ms |
|---|---|
| `loadAnalyticsSnapshot` (one of five queries) | 199 |
| `flattenSets` ×1 | 84 |
| **`flattenSets` ×8** | **447** |
| raw `sets` table scan | 150 |

### What was actually wrong

1. **The eight dashboards each flattened the whole database.** `flattenSets` was
   called in a `useMemo` in the *section* component, which is the parent of
   `AnalyticsSection` — so it ran whether the section was open or not. Seven of
   eight flattens were for collapsed sections nobody was looking at.
2. **The page made five separate queries** that re-read `exercises` three times,
   `workouts` twice and `gyms`/`muscle_groups`/`equipment` twice each, and gated
   the first paint on the slowest of the five.
3. **`localDayKey` used date-fns `format`**, which rebuilds its formatter on every
   call (~5 µs), and `flattenSets` called it **inside the per-set loop** — 8,296
   calls per flatten instead of 182 (once per workout).
4. **The dashboard read every set to render three cards.**

### What changed

- `flattenSets` caches its derived indexes (exercises, links, workouts, and the
  day per workout) in a `WeakMap` keyed on the snapshot object, so the eight
  sections share one pass of map-building and invalidation follows `useLiveQuery`
  for free.
- `AnalyticsSection` takes `open` as a controlled prop, and each section gates its
  flatten on it. Collapsed dashboards now cost nothing, which also means opening
  one is instant.
- `loadAnalyticsData` reads each table exactly once and assembles all five shapes.
- `localDayKey`/`localMonthKey` are hand-rolled from the local date getters, with
  `dates.test.ts` pinning them to date-fns's output so the optimisation cannot
  change what a "day" means.
- `listHistoryEntries({ limit })` only summarises the newest N workouts.

**Result on the same data:** DB load 495 ms → **209 ms**; the page's flattening
447 ms → **9 ms**. Roughly 940 ms → 250 ms of work, plus a faster `localDayKey` on
every other route.

### One optimisation deliberately not taken

Narrowing the history child reads with
`db.sets.where("workout_exercise_id").anyOf(linkIds)` looks like the obvious win,
and in a browser it probably is — a real IndexedDB resolves `anyOf` as a union of
index cursors. But measured under `fake-indexeddb`, which walks the index once per
key, it took **887 ms for ~30 keys against 276 ms for the full table scan**.

Shipping a change that is 3× slower in the only environment we can measure, on the
strength of an unverifiable assumption about the target environment, is precisely
the mistake this project keeps making. The scan stays, the reason is recorded at
the call site, and the durable fix is noted: `deleted_at` cannot be indexed because
IndexedDB will not index `null`, so a full predicate scan is the shape this schema
imposes. An indexed non-null marker column would fix it properly, and that is a
schema version bump for a later phase.

**Lesson.** The wins came from doing *less work* — one query instead of five, one
flatten instead of eight, one date parse per workout instead of per set — not from
micro-optimising the work that was already happening. Measure first: two of the
four causes were invisible from reading the code, and the "obvious" index
optimisation measured *worse*.

## D-17 — Bundle diet: drop date-fns and dead dependencies, remove dead loaders

**Context.** A cold dashboard load was 996 KB of preloaded JavaScript. Profiling
the build chunks and grepping `src/` for real import sites surfaced four
unused dependencies and six dead functions.

### Unused dependencies removed

`zustand` (imported nowhere — only a doc comment mentioned it), `@supabase/supabase-js`
(only the string literal `"supabase"` storage-mode value, no import; it returns in
Phase 8), and `@radix-ui/react-tabs` (no importer). None were bundled, so this is
hygiene rather than bytes — but a dependency that is not imported is exactly the
"unnecessary code" a code review should flag.

### date-fns removed entirely

date-fns was in a shared vendor chunk that loads on every route, and its `format`
rebuilds the formatter on every call — which is why `flattenSets` calling it once
per set mattered. Every use moved to native `Date` arithmetic in `lib/dates.ts`:

- `localDayKey` / `localMonthKey` / `localYearKey` from the local date getters;
- `parseDayKey` for the one case where `new Date(string)` is wrong: a date-only
  `yyyy-MM-dd` key is parsed by the spec as UTC midnight, which in a negative-offset
  time zone is the previous local day, so it is split and built with the local
  constructor instead;
- `startOfWeekMonday` (Monday-first), `startOfLocalMonth`, `startOfLocalYear`,
  `subtractDays`/`subtractMonths`/`subtractYears` (with day-of-month clamping),
  `calendarDaysBetween`, and the display formatters.

`dates.test.ts` now pins **every** function to date-fns's output — across DST
transitions, month/year boundaries and the Feb-29 / Jan-31 clamping cases — with
date-fns retained only as a dev dependency for that comparison. Result: 996 KB →
977 KB preloaded, and date-fns is gone from the hot path of every page.

### Dead loaders removed

After `loadAnalyticsData` consolidated the page's five queries into one, the six
functions it replaced (`loadAnalyticsSnapshot`, `loadNameMaps`, `loadFilterOptions`,
`loadDurationMap`, `loadPrRecords`, `loadBodyWeightEntries`) had zero callers and
were deleted rather than left to rot alongside their replacement.

### How to load the app in optimal time (as it stands)

- **recharts (437 KB) is already route-split** — it is not preloaded on the
  dashboard and only fetches on first navigation to Analytics.
- **Route data is read once per page**, and collapsed analytics dashboards do no
  work, so *navigation* is now ~250 ms of data work on the heaviest route.
- The remaining ~224 KB framework chunk (React + ReactDOM + Next runtime) is the
  floor for a client-rendered App Router app; a static-export PWA cannot
  server-render below it.
- The next lever, if wanted, is **lazy-loading zod + papaparse** (used only by the
  Data Management import/export path, but currently grouped into a shared vendor
  chunk by Turbopack) behind a dynamic `import()` — deliberately not done here
  because the pure `planImport` flow is synchronous and converting it to async
  imports ripples through the UI. Recorded as a known follow-up, not a silent skip.

## D-18 — Indexable `deleted` flag (versioned Dexie migration, v1 → v2)

**Context.** AD-2 stores deletes as a `deleted_at` timestamp that is `null` for live
rows. IndexedDB **cannot index `null`**, so every "live rows" query was a full
predicate scan — measured at 191 ms for the 8,296-set table. This was called out in
D-16 as the durable fix, deferred to the Phase 9 hardening pass.

**Decision.** Add a `deleted: 0 | 1` column to every synced table as the indexable
mirror of `deleted_at`, kept in lock-step by the row helpers:

- `newRow` → `deleted: 0`; `softDeleteRow` → `deleted: 1`; `restoreRow` → `deleted: 0`.
- `db.ts` declares a **new** `version(2)` (the v1 block is left untouched, per
  AD-2) whose `stores()` adds `deleted` to the indexed path and whose `upgrade()`
  back-fills it from `deleted_at` for existing rows.
- The central `listLive` and the three hot scans (analytics snapshot, history list,
  PR rebuild) now read `where("deleted").equals(0)` instead of filtering on
  `deleted_at`. The ~90 remaining `deleted_at === null` filters stay as-is: they are
  still correct because the two fields move together, so only the scans worth
  optimising were converted.

**Why a separate flag rather than reusing `deleted_at`.** Storing a sentinel in
`deleted_at` would break the timestamp's meaning (and its display use), and
IndexedDB's `null`-indexing limitation is exactly what the flag sidesteps.

**Round-trip.** The v2 export writes live rows verbatim (so `deleted: 0` travels
with them); the v2 JSON schema defaults `deleted` to `0`, so a file exported before
the flag existed still parses. The v2 CSV import defaults it too, since an export
never contains a soft-deleted row.

**Verification.** `db-migration.test.ts` builds a **v1** database by hand (no
`deleted` column), opens the app's v2 schema so the real `upgrade()` runs, and
asserts the flag is `0`/`1` correctly, `deleted_at` survives, and the index actually
filters. The two PR tests that soft-deleted by writing `deleted_at` directly were
updated to also set `deleted: 1`, which is what the invariant requires.

**Result.** Sets scan 191 ms → 91 ms and links 41 ms → 15 ms under fake-indexeddb,
whose index reads are slower than a browser's; the real browser gains are larger.
The schema is now in a position to index other predicates (e.g. `status`) the same
way, without further migration ceremony.

## D-19 — End-to-end tests run against the built static export

**Context.** §12 asks for a Playwright pass over `start → log → finish → history →
analytics` at a 390×844 viewport. The obvious wiring is to point Playwright at
`next dev`, which needs no extra machinery.

**Decision.** The suite runs against **`out/`** — the actual shipped artifact —
served by `scripts/serve-out.mjs`, a ~60-line dependency-free `node:http` static
server. Three reasons the dev server was rejected:

1. The app ships as a static export with `trailingSlash: true`, so routing is a
   host-level contract (`/history/` → `out/history/index.html`). Testing against
   `next dev` would not exercise it, and D-8 exists precisely because that contract
   is easy to break.
2. `next dev` compiles routes on demand, so the first assertion in a test races the
   compiler rather than testing the app.
3. The dev build has **no service worker** (`disable` in development), so the
   production shell would be untested.

`playwright.config.ts` sets `webServer.command` to the static server, so
`npm run test:e2e` builds then serves then tests. `out/` is git-ignored, which is
why the npm script builds first rather than assuming it exists.

**Locators are accessible roles and labels throughout** (`getByRole`,
`getByLabel`, `getByPlaceholder`), so the same assertions double as a smoke test for
the a11y wiring. Three things this surfaced, all real product behaviour worth
knowing rather than test bugs:

- The **seed creates no exercises**, only gyms, equipment, muscle groups, rep types
  and plates, so the flow creates one through the Exercise Library — which also
  covers the Settings CRUD path.
- An exercise card is **collapsed when added** (`openCards[link.id] ?? false`), so
  the test expands it before logging a set.
- The summary route carries the workout id as a **query parameter**
  (`/workout/summary/?id=…`), so the URL assertion cannot be anchored at the end.

**Coverage.** Two tests: the full flow above, and a reload check that a live workout
survives a page reload — the "local-first" promise, which is otherwise only asserted
at the repo layer.

**Still open in Phase 9.** CSP `script-src` is still `'unsafe-inline'` in
`netlify.toml`; replacing it with build-time `sha256` hashes is a build-script change
that needs a browser to validate (a wrong hash bricks the app). And the a11y work so
far is the locator-level wiring plus the `jsx-a11y` lint rules — a screen-reader pass
and a contrast audit remain.









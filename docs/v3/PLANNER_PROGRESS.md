# peakHEALTH — Workout Planner: Progress Log

> One entry per planner phase. Read at the start of every planner chat, updated at
> the end. This is the hand-off between Freebuff (app) and Josh (server).

**Branch:** `v4-planner` (created from `master`; replaces the brief's
`feature/workout-planner`, per Josh's instruction)
**Brief:** `docs/v3/PLANNER_BRIEF.md` v1.3

---

## Phase P0 — Discovery

**Status:** complete. Docs only — no `src/` or `server/` file changed.

### Files changed

| File | Change |
| :--- | :--- |
| `docs/v3/PLANNER_DISCOVERY.md` | **new** — the 11 questions with file paths, the three recommendations, the risk list, and an empty `## Decisions (Josh)` section |
| `docs/v3/PLANNER_PROGRESS.md` | **new** — this file |

### What the discovery found (short form)

- Exercises have muscle groups and one equipment link. There is **no** movement
  pattern, no compound/isolation flag, and no built-in exercise catalogue (the
  seed creates none).
- Sets have `completed` + `completed_at` and nothing else resembling a plan: no
  target reps, target weight, rest, RPE or RIR. Warm-up is a set **type**.
- **A stored set with `completed: false` is already excluded** from PRs,
  analytics, volume, totals and the server's coach tools. P4.4 therefore needs
  tests that prove it, not new filters.
- `server/` has none of the planner endpoints, no `workout_plans` table, and no
  `features` flag. `POST /api/v1/coach` answers `429 busy`; there is no
  `ai-status`.
- Migrations are one idempotent `migrate()` with `GRANT`-based roles, not
  numbered files and not RLS.
- Sync drops unknown fields in both directions, so every new column needs an
  edit on the app **and** in `server/src/schema.ts`.
- The daily check-in has no Dexie storage and no dedicated API call: it arrives
  inside `GET /api/v1/coach/messages` and is rendered from `kind: "daily"`.

### Decisions made

None. P0 is observation only. The three recommendations in
`PLANNER_DISCOVERY.md` §12 are proposals for Josh, not decisions:

1. Exercise tags: **C** — default map by normalized name, with an optional
   synced override column.
2. Planned sets: **fields on the existing `sets` rows** (`target_reps_min`,
   `target_reps_max`, `completed: false`).
3. What P4 needs from Josh first: the planner endpoints, `features.planner`, and
   the 409 decision.

### Conflicts with the brief (recorded, not resolved)

| # | Brief says | Repo says |
| :--- | :--- | :--- |
| 1 | Branch `feature/workout-planner` from `master` | Josh asked for `v4-planner`; it exists on `origin` at `507cc64` and is used here |
| 2 | Merge or drop `ui/coach-redesign` before P4 | No such branch; `origin` has `ui-redesign`. `v4-planner` already contains the coach redesign commits |
| 3 | `409 ai_busy` from `POST /api/v1/coach` | Today it is `429 busy` |
| 4 | `features.planner` read at startup | No endpoint returns features; `GET /api/v1/me` returns `ServerUser` only |

### Verification

```
git status --short   → only the two docs/v3/PLANNER_*.md files
git diff --stat      → no src/ or server/ paths
```

`npm test` / `npm run build` were **not** re-run: P0 changes no code, and
dependencies are not installed in this sandbox. The last recorded run on the
same code (v3 Phase 6) was 43 files / 509 tests passed and a clean build.

### Anything uncertain

- Nothing in the app was read only superficially; every claim in
  `PLANNER_DISCOVERY.md` names a file, and several name a line.
- The brief's P0 kickoff prompt says to answer "all 11 questions". Done, in the
  same order as the brief.

### Josh must do

1. Read `docs/v3/PLANNER_DISCOVERY.md`, especially §12 (recommendations) and §13
   (12 risks/questions).
2. Write binding answers under `## Decisions (Josh)` at the top of that file —
   at minimum: tags (A/B/C), planned sets (fields vs separate), `plan_id` (synced
   or local), `features.planner` endpoint, and 409 vs 429.
3. Confirm the `v4-planner` branch name and that no `ui/coach-redesign` merge is
   pending.
4. P0.5 (remove the check-in) and P4 (planner UI) stay blocked on those answers
   only where noted; P0.5 can start immediately.

---

## Decisions (9 Dec 2026)

Josh answered the three P0 recommendations. The binding text is under
`## Decisions (Josh)` at the top of `docs/v3/PLANNER_DISCOVERY.md`.

| Question | Decision | What the app must do |
| :--- | :--- | :--- |
| Exercise tags | **C** — a default map on the normalized name, resolved at plan time and kept dynamic | Nothing in v1: no tag column and no tag UI. The engine reads the exercise's **current name**, so a new, renamed or deleted exercise needs no app change and no re-tagging. |
| Planned sets | **2** — fields on the existing `sets` rows | P4.4 adds `target_reps_min` / `target_reps_max` and creates each planned set with `completed: false` |
| `plan_id` | **3** — a synced column on `workouts` | P4.4 adds `workouts.plan_id` and the five §9 edits |

Josh does the `server/` setup after the app portion is done, then we test
together. The questions that his server work answers (`features` endpoint, unit
spelling, `409` vs `429`, `LoadSuggestion[]`, `completedSets`, rest per block,
focus mapping) are listed at the end of the decisions section and are not
blocking the app code, which follows the brief's §3 contract.

---

## Phase P0.5 — Remove the daily AI check-in (app side)

**Status:** complete. `server/` untouched.

### Files changed

| File | Change |
| :--- | :--- |
| `src/features/coach/components/DailyCheckInCard.tsx` | **deleted** |
| `src/features/coach/index.ts` | removed the card export |
| `src/features/coach/components/CoachThread.tsx` | removed the card import and its `kind === "daily"` branch |
| `src/features/coach/components/HistoryDrawer.tsx` | one row shape only: title is the question, `MessageSquare` icon, no `Sun` branch |
| `src/features/coach/logic/conversation.ts` | `ConversationItem` has no `kind`; `historyItems` **drops** server `kind: "daily"` rows; `itemPreview` and `toSessionTurn` simplified |
| `src/features/coach/components/CoachScreen.tsx` | comment only (the feed no longer carries check-ins) |
| `src/lib/sync/apiTypes.ts` | comment only: `kind: "daily"` stays in `CoachMessage` until Josh removes the rows |
| `src/features/coach/components/CoachScreen.test.tsx` | the drawer test now asserts a check-in is **not** listed, and counts one item |
| `docs/SYSTEM_DESIGN.md` | the Coach component list no longer names the card |

### What was removed and what stayed

- Removed: the card, its export, the thread's daily branch, the drawer's
daily title / icon / colour branch, and the daily branches in the three
conversation helpers.
- The feed is filtered at one boundary (`historyItems`), so a `kind: "daily"`
row that the server still sends never reaches the drawer, the badge or the
thread. Existing local data is untouched: check-ins were never stored in Dexie
and there is no migration.
- Kept on purpose: `CoachMessage.kind: "question" | "daily"` in
`src/lib/sync/apiTypes.ts` (the server can still send `"daily"` until Josh's
removal lands, and narrowing the union would make the filter a type error), and
the `daily_limit` error code, which is the **question** limit, not a check-in.

### Acceptance grep (`grep -rin "daily-summary\|dailySummary\|check-in" src`)

8 matches, all intentional:

| File:line | Why it stays |
| :--- | :--- |
| `src/lib/sync/apiTypes.ts:139,140` | comment: the `"daily"` member is kept until the server stops sending it |
| `src/features/coach/logic/conversation.ts:116` | comment on the filter that drops daily rows |
| `src/features/coach/components/CoachScreen.test.tsx:265,273,282,288,289` | the test that proves a check-in is not listed |

No `daily-summary` or `dailySummary` string exists in `src/` at all.

### Checks

```
npm test       → 44 files, 519 tests passed
npm run build  → exit 0 (static export + service worker written)
git status server/ → empty
```

### Hand-off for Josh (server side only, not edited here)

1. `POST /internal/daily-summary/run` and `handleDailySummary` in
   `server/src/routes/coach.ts`.
2. `coach_messages` rows with `kind = 'daily'` (and any `kind` check in
   `server/src/rows.ts` / `server/src/schema.ts`).
3. `docs/v3/API_CONTRACT.md:111` still describes the check-in in the
   `GET /api/v1/coach/messages` response.
4. `scripts/dev-mock-api.mjs` has `MOCK_DAILY=1` and one seeded "Morning
   check-in". It stands in for the server, so it was left as is; the app now
   ignores that row. Remove it with the server work if you prefer.
5. No n8n daily workflow exists, so nothing to retire there.

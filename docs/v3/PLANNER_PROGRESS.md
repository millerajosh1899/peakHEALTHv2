# peakHEALTH — Workout Planner: Progress Log

> One entry per planner phase. Read at the start of every planner chat, updated at
> the end. This is the hand-off between Freebuff (app) and Josh (server).

**Branch:** `v4-planner` (created from `master`; replaces the brief's
`feature/workout-planner`, per Josh's instruction)
**Brief:** `docs/v3/PLANNER_BRIEF.md` v1.3

**Status:** the app side is complete (P0 → P5). **Ready for Josh's merge & phone
check.** The app has not been tried against a real planner API: `server/` does
not have the six endpoints yet.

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
| 4 | `features.planner` read at startup | **Dropped** 10 Dec 2026: the user switch replaced it (see *Change of contract*) |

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

---

## Phase P4 — App: request, preview, start workout

**Status:** the app side is complete (P4.0–P4.5). It has **not** been tried end to
end: `server/` does not have the planner endpoints yet. Josh builds those next,
then we test on the phone.

### What the app now does

| Step | What was built |
| :--- | :--- |
| **P4.0** | `src/lib/aiBusy.ts`: one shared AI lock for both sub-tabs, mirrored to `sessionStorage`, stale after 120 s, reconciled with `GET /api/v1/coach/ai-status` on mount and on returning to the foreground, and polled every 5 s (max 2 min) after a `409`. Coach cannot submit while the Planner holds it, and the Planner cannot build while Coach holds it. |
| **P4.1** | `CoachScreen` has two sub-tabs, **Coach** and **Planner**, always shown. The last sub-tab is remembered in `sessionStorage`, and `/coach/?tab=planner` opens the Planner. Deep links in this static export are read after mount, not during prerender. |
| **P4.2** | `PlannerForm`: time chips 20/30/45/60/75/90 plus Other (15–120, default 45), focus, energy, a searchable Avoid list (exercises and 8 movement words), and a 200-character note. Build is disabled while busy, while the other tab holds the lock, and offline. The last request is remembered in `localStorage`. The draft plan is kept in Dexie's `meta` table, and the recent plans come from `GET /api/v1/coach/plans`. |
| **P4.3** | `PlanPreview`: title, "44 of 45 min", source badge, warnings, collapsible *Why this plan*, superset brackets ("Superset A"), per-row load-source chip, sets and weight steppers, Details (why, load reason, last performance, "estimated" e1RM), Swap, Remove, Start, Rebuild, Discard. A swap asks `POST /api/v1/coach/plan/load` and falls back to **Pick weight** when that call fails. Start sends `{ status: 'started', workout_id }`; Discard sends `{ status: 'discarded' }`. |
| **P4.4** | `startWorkoutFromPlan` creates a normal workout with `workouts.plan_id`, one `workout_exercises` row per exercise (superset members share an id), and one `sets` row per planned set: `completed: false`, `completed_at: null`, `target_reps_min`, `target_reps_max`, `reps` = the plan's minimum, weight in stored lbs, set type = the first type that counts for PRs. Sets with no plan show no target. The live SetRow now shows **Target 8–10 reps**. |
| **P4.5** | Tests below. |

### Files changed

| Area | Files |
| :--- | :--- |
| Shared lock | `src/lib/aiBusy.ts` (**new**) |
| API | `src/lib/sync/apiTypes.ts` (plan types, `features` on `ServerUser`), `src/lib/sync/serverClient.ts` (6 calls, 4 error kinds, server message preserved) |
| Data | `src/lib/db-types.ts` (`plan_id`, `target_reps_*`), `src/lib/db.ts` (version 5 back-fills them) |
| Workout | `src/features/workout/planStart.ts` (**new**), `repo.ts`, `sets-repo.ts`, `logic/prefill.ts` (`workingSetTypeId`), `components/SetRow.tsx`, `index.ts` |
| Planner | `src/features/planner/**` (**new**): logic, components, draft, swap, feature gate, barrel |
| Coach | `CoachScreen.tsx` (sub-tabs, lock, deep link), `AskBox.tsx` (busy notice) |

### Checks (all run in this chat)

```
npm run lint      → exit 0
npx tsc --noEmit  → exit 0
npm test          → 49 files, 559 tests passed
npm run build     → exit 0
```

New test files: `src/lib/aiBusy.test.ts`, `src/features/planner/logic/planner.test.ts`,
`src/features/planner/components/PlannerPanel.test.tsx`,
`src/features/workout/planStart.test.ts`,
`src/features/coach/components/CoachTabs.test.tsx`.

### What Josh must add (the app is waiting on these)

1. The endpoints in the brief §3: `POST /api/v1/coach/plan`,
   `POST /api/v1/coach/plan/load`, `GET /api/v1/coach/ai-status`,
   `GET /api/v1/coach/plans`, `GET /api/v1/coach/plans/:id`,
   `POST /api/v1/coach/plans/:id/status`.
2. ~~`features: { planner: boolean }` on `GET /api/v1/me`.~~ **Not needed any
   more** — Josh replaced the server flag with the local switch (see *Change of
   contract* below).
3. `server/src/schema.ts`: `sets.target_reps_min`, `sets.target_reps_max`,
   `workouts.plan_id`. Without them sync silently drops the values, exactly as
   §9 of the discovery says.
4. `409` with `{ error: 'ai_busy', activeKind, retryAfterSeconds }` from both
   `/coach` and `/coach/plan`. The app maps the code `ai_busy`; today's
   `429 busy` still reaches Coach as the old "still working" message.

### Open points (recorded, not guessed)

| # | Point | What the app does today |
| :--- | :--- | :--- |
| 1 | **Swap filter** (brief: "same movement pattern") | The app has no movement tag, so the sheet puts exercises that share a muscle group first, then the rest, each with its last-used date. A real pattern filter needs the tag from the engine. |
| 2 | **`avoid` values** | Exercise **ids** plus 8 bare pattern words: push, pull, squat, hinge, lunge, carry, core, cardio. The contract has no enum, so this is the app's choice — confirm or name the words Josh expects. |
| 3 | **Rest per block** | Shown as text next to the superset label ("120s rest after each round"). Not stored: `sets` has no rest column, and the rest timer is still an untethered stopwatch. |
| 4 | **`LoadSuggestion[]` shape** | The app reads `exerciseId`, `sets`, `repMin`, `repMax`, `weight`, `weightUnit`, `loadSource`, `loadReason`; anything missing falls back to the current row / Pick weight. |
| 5 | **Import / export** | The v2 JSON export schema does not know `plan_id` or the target columns, so they are dropped on export and import. Nothing breaks; say if you want them carried. |
| 6 | **Recent plans** | Listed read-only (title, date, minutes, status, adherence when the server sends `completedSets`/`plannedSets`). Opening one is P5. |

### Conflicts with the brief

None. The one deviation is deliberate and small: the swap picker uses muscle
groups instead of movement patterns, because the pattern tag does not exist in
the app (open point 1).

---

## Change of contract — the user switches Coach and Planner (10 Dec 2026)

Josh replaced the server feature flag with a user switch:

> "have it always available, but put a switch in settings/appearance that allows
> you to turn on or off coach / planner."

| Area | Change |
| :--- | :--- |
| Gate | `usePlannerEnabled` and `ServerFeatures` are gone. `GET /api/v1/me` no longer needs `features`; the app does not call `me()` for a flag. |
| Nav | Coach is always listed (`visibleNavItems(coachEnabled)`), signed in or not. Without a server the screen shows its not-connected state instead of the tab disappearing. |
| Switch | Settings → Appearance → **Coach and Planner** (`components/ui/Switch`). The value is `meta.coachEnabled` (`'1'`/`'0'`), on by default. |
| Tests | `CoachTabs.test.tsx` asserts the sub-tab shows and `me()` is not called; new `nav-items.test.ts` and `AppearanceSettings.test.tsx`. |

This deviates from brief items 7 and 10 and from §P4.1 ("hide the Planner sub-tab
when `features.planner` is `false`"). There is no server flag; Josh's call.

**Decision:** the switch is **per device**, in `meta`, like the nav orientation
pin. A synced `profiles` column would need a change in `server/`, and the switch
is a display choice, not data.

---

## Phase P5 — Feedback loop, chat entry, docs

**Status:** complete. App side only; `server/` untouched.

| Item | What was built |
| :--- | :--- |
| **P5.1 Planned vs. actual** | `src/features/planner/completePlan.ts`: when a workout that has `plan_id` is finished (live screen, **Finish**), it sends `POST /api/v1/coach/plans/:id/status` `{ status: 'completed' }`. Fire-and-forget with one retry; nothing is sent on a local-only device. It never delays the summary screen. |
| **P5.2 Adherence** | Already done in P4: `RecentPlans` shows "12 of 15 sets done" via `adherenceLabel` when the server sends `completedSets` and `plannedSets`. The app still computes nothing. |
| **P5.3 Chat entry** | `src/features/planner/logic/planIntent.ts` finds the minutes in a message that says "plan" and gives a length (15–120 min; hours are converted). The composer then shows **Build a 40-min plan**. Picking it writes the minutes into the remembered request and opens the Planner with them chosen. It never sends the question and never builds on its own. |
| **P5.4 Docs** | `docs/v3/PLANNER.md`: app flow, planned sets, server calls and their fallbacks, shared AI-busy behaviour, chat shortcut, checks. |
| **P5.5 Final pass** | Removed the unused `requestSummary` helper and its barrel export. Searched the planner and coach modules for exports with no importer; nothing else was dead. |

### Files changed

| Area | Files |
| :--- | :--- |
| Plan status | `src/features/planner/completePlan.ts` (**new**) + `completePlan.test.ts` (**new**), `src/app/workout/live/page.tsx` (Finish imports it by path, so the Planner components stay out of that bundle) |
| Chat chip | `src/features/planner/logic/planIntent.ts` (**new**) + `planIntent.test.ts` (**new**), `src/features/coach/components/AskBox.tsx` (suggestion prop), `CoachScreen.tsx` (chip, `selectTab`), `CoachTabs.test.tsx` |
| Clean-up | `src/features/planner/logic/request.ts`, `src/features/planner/index.ts` |
| Docs | `docs/v3/PLANNER.md` (**new**), this file |

### Checks (run in this chat)

```
npm run lint      → exit 0
npx tsc --noEmit  → exit 0
npm test          → 53 files, 574 tests passed
npm run build     → exit 0
```

### Not checked by hand

- The chat chip and the completion call were not seen in a browser: the preview
  does not hydrate React in this VM, and `server/` has no planner endpoints to
  answer either call. Both are covered by tests against a fake client only.
- `POST /api/v1/coach/plans/:id/status` with `{ status: 'completed' }` is still
  the one endpoint Josh must accept for this phase; the body is already the
  brief's shape.

### Still open (unchanged from P4)

Swap filter, `avoid` words, rest per block, `LoadSuggestion[]` shape, import and
export of the new fields, and opening an old plan from the recent list.

---

**Ready for Josh's merge & phone check.**

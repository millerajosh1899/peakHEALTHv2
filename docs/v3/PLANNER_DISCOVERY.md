# peakHEALTH — Workout Planner: Discovery (P0)

> **Phase P0 complete. No `src/` or `server/` file was created, changed or deleted.**
> Read against branch `v4-planner` at commit `507cc64`. `server/` was read read-only.
> Files changed by this phase: this file and `docs/v3/PLANNER_PROGRESS.md` only.

---

## Decisions (Josh)

> Answered by Josh on 9 Dec 2026. These are binding for P4. The questions still
> open are listed at the end of this section.

**1. Exercise tags — option C: a default map on the normalized name.**

- The planner resolves a tag from the exercise's **current name** at plan time:
  normalize the name, look it up in the movement map. No tag is stored on the
  exercise when it is created and nothing is cached.
- It must stay **dynamic**, because the athlete can add, rename or delete an
  exercise at any time:
  - a **new** exercise needs no tagging step — its name is enough;
  - a **rename** takes effect on the next plan, because the name is read then;
  - a **delete** leaves nothing behind — no tag row, no clean-up.
- Consequence for the app: **no new column and no UI in v1.** The optional
  override column in §12.1 is not built now, because no screen would write it and
  an unused synced column costs five edits on each side. If the map mis-tags a
  movement later, add it then: app `exercises.movement_pattern` (nullable), and
  the map reads the override first, then the name.
- Josh owns the name map and the normalisation, because the engine runs on his
  server. The app never sends a tag and never invents one.

**2. Planned sets — option 2: fields on the existing `sets` rows.**

- `sets.target_reps_min` and `sets.target_reps_max` (nullable integers). The
  planned weight stays in `sets.weight`, and the set is created with
  `completed: false`.
- App side is P4.4 (the five edits of §9). Josh adds the two columns to
  `server/src/schema.ts`.

**3. `plan_id` — option 3: a synced column on `workouts`.**

- `workouts.plan_id` (nullable text), so plan adherence survives a reinstall and
  is visible on another device.
- App side is P4.4; Josh adds the same column to `server/src/schema.ts`.

**Still open.** These are answered by Josh's server work (P1–P3). They do not
block the app code, which follows the brief's §3 contract until Josh says
otherwise: §13 items 2 (`features` endpoint), 3 (unit spelling), 4 (`409` vs
`429`), 6 (unknown exercise ids), 7 (`LoadSuggestion[]` shape), 8
(`completedSets`/`plannedSets`), 9 (rest per block), 10 (focus mapping). Item 11
(check-in scope) is settled by the brief: the app side goes in P0.5 and Josh
removes the server side. Item 12 (branch) is settled: work stays on `v4-planner`.

---

## 1. Exercise model

**Where exercises live**

| Layer | Where | Fields |
| :--- | :--- | :--- |
| App (Dexie) | `src/lib/db-types.ts:99` `Exercise extends BaseRow` | `name`, `type` (`"weight" \| "cardio"`), `equipment_id`, `muscle_group_ids: string[]`, `notes`, `plate_calc_enabled`, `bar_weight`, `plate_mode` |
| Server (Postgres) | `server/src/schema.ts` → `TABLE_COLUMNS.exercises` | the same columns |

Exercises are **user-created rows**, not a built-in catalogue: `createExercise`
in `src/features/exercises/repo.ts` is the only creator. The first-run seed adds
no exercises — `src/lib/seed.test.ts:115` asserts `db.exercises.count() === 0`
after `ensureSeeded`. `muscle_groups` and `equipment` are also user rows (seeded
with 11 groups and 8 equipment names in `src/lib/seed.ts`).

**Tags that exist**

- Muscle group: `muscle_group_ids` (a JSON array of user-defined ids), indexed
  `*muscle_group_ids` in `src/lib/db.ts:82`.
- Equipment: one `equipment_id` per exercise (nullable).
- Movement type: only `type: "weight" | "cardio"`.

**Tags that do not exist**

- No movement pattern (push/pull/squat/hinge/carry …). `grep -i "movement"` in
  `src/` matches only copy ("the movements you train") and the v1 importer's
  `isSameMovement`, which compares name + equipment + muscle groups.
- No compound / isolation flag, no bodyweight flag, no skill level, no
  "primary muscle" field.

**Id stability**

Ids are UUID v4 made on the client (`src/lib/ids.ts` `newId`, AD-9) and every
synced table uses `id TEXT PRIMARY KEY` on the server (`server/src/migrate.ts`).
The same id survives push, pull and a reinstall, so a plan can safely refer to an
exercise id.

---

## 2. Workout and set model

| Row | File:line | Fields |
| :--- | :--- | :--- |
| `Workout` | `src/lib/db-types.ts:123` | `title`, `status` (`active`\|`paused`\|`completed`), `started_at`, `ended_at`, `paused_at`, `paused_total_seconds`, `duration_seconds`, `gym_id`, `gym_other`, `split_day_id`, `focus_label`, `notes` |
| `WorkoutExercise` | `src/lib/db-types.ts:140` | `workout_id`, `exercise_id`, `position`, `superset_id` (nullable), `notes` |
| `WorkoutSet` | `src/lib/db-types.ts:149` | `workout_exercise_id`, `position`, `set_type_id`, `weight`, `reps`, `duration_seconds`, `distance`, `speed`, `completed`, `completed_at`, `plate_config` |

`server/src/schema.ts` mirrors all three, including `superset_id`,
`plate_config` (JSONB) and `completed` (BOOLEAN).

**Planned / not-yet-completed sets:** there is no planned set, no target reps
and no target weight. `completed: false` is the closest thing, and it means "a
set the athlete added but did not tick off" — `setSetCompleted` in
`src/features/workout/sets-repo.ts` writes `completed` + `completed_at`.

**"Set completed"** is `completed === true`, with `completed_at` stamped at that
moment and cleared on un-tick.

**Warm-up flag:** no flag on the set. A warm-up is a **set type** row —
`src/lib/seed.ts` `SEED_SET_TYPES` seeds `Warm-up` and `Cool-down` with
`counts_for_prs: false`. The first set of an exercise defaults to that type
(`warmupSetTypeId` in `src/features/workout/logic/prefill.ts`).

**RPE / RIR:** none, anywhere.

**Rest time:** no stored rest. `src/features/workout/components/RestTimer.tsx`
is an untethered stopwatch in the header; it writes nothing.

**Supersets / grouping:** `workout_exercises.superset_id`; members are
consecutive and share the id (`createSuperset` in `sets-repo.ts`). A group of one
member dissolves back to `null` on removal. The live screen renders them as
blocks (`src/app/workout/live/page.tsx` `blocks` memo).

---

## 3. Workout timing

Yes. `started_at` on create (`startWorkout`), `ended_at` +
`duration_seconds` on finish (`finishWorkout`), and `paused_at` /
`paused_total_seconds` for pauses. Elapsed time is always derived, never ticked
into storage (`src/features/workout/logic/timer.ts`).

---

## 4. Units

- **One unit per athlete, not per set.** `profile.weight_unit: "lbs" | "kg"`
  (`src/lib/db-types.ts:60`), read across the UI via `useProfile()`. A
  `WorkoutSet.weight` has no unit column; it is in the profile's unit.
- `plates.unit` is separate per plate row (`Plate extends BaseRow`), because a
  gym's plates can differ from the athlete's display unit.
- **Spelling mismatch to watch:** the app and server use `"lbs"`; the Planner
  API contract in the brief uses `"lb"`. See §13.
- The server's coach payload already resolves the athlete's unit this way:
  `weightUnitFor` in `server/src/routes/coach.ts` returns `"kg"` or `"lbs"`.

---

## 5. Workout UI

**Flow:** `/workout/start/` (`src/app/workout/start/page.tsx`) → `startWorkout`
→ `/workout/live/` (`src/app/workout/live/page.tsx`, 653 lines).

- Start form takes gym (default `profiles.last_gym_id`), focus (default the next
  day of the active split) and creates the workout only. It does **not** accept
  a pre-set exercise list.
- Live screen owns the active workout: `useActiveWorkout()`, `listWorkoutExercises`,
  `listSetsForWorkout`.
- Add exercise: `handleAddExercise` (`page.tsx:329`) → `addExerciseToWorkout` →
  one `addSet` at `0 × 0` with the warm-up type → `prefillFirstSet` fills
  AD-11 weight a moment later.
- Add set: `addSetForExercise` (`page.tsx:264`) → copies the previous set's type
  → `resolvePrefill` → `addSet`.
- Supersets: `SupersetSheet` → `createSuperset({ rounds })` creates the links and
  `rounds` "Super Set" sets on each member.
- Finish: `handleFinish` → `finishWorkout` → `/workout/summary/` → PR rebuild.
- Discard: `deleteWorkout` (soft-deletes the workout, links and sets).

**Can it open with pre-filled sets?** Only from *history*: the prefill helpers
copy weight/reps from the most recent completed workout
(`src/features/workout/prefill-loader.ts`, `logic/prefill.ts`). There is no
entry point that seeds sets from a supplied list, so P4.4 needs one. The repo
functions it needs already exist: `startWorkout`, `addExerciseToWorkout`,
`addSet`, `createSuperset`, `updateSet`.

---

## 6. Analytics / PR code

| Concern | Where | How uncompleted sets are excluded |
| :--- | :--- | :--- |
| PR eligibility | `src/features/prs/logic/buildBoard.ts:48` `isQualifyingSet` | requires `completed && reps >= 1 && exerciseType === "weight" && countsForPrs` |
| PR persistence | `src/features/prs/repo.ts` `toFacts` → `rebuildAllBoards` / `rebuildBoardsForExercises` | calls `isQualifyingSet`; derived `pr_records` never sync |
| Analytics facts | `src/features/analytics/logic/flatten.ts:139` and `:173` | skips non-`completed` workouts and `!set.completed` sets |
| Volume / reps / set counts | `src/features/workout/logic/totals.ts:25-45` | volume and reps over completed sets only; `totalSets` counts all |
| e1RM | `src/features/analytics/logic/aggregations.ts` and server `get_exercise_history` | both use `weight × (1 + reps/30)` over completed sets |
| History detail | `src/features/history/components/WorkoutDetailExercise.tsx:74` | shows a `Not completed` chip; does not count it |

So a stored-but-uncompleted set is **already** excluded from PRs, analytics,
volume and the coach's server-side tools (`server/src/tools.ts` filters
`s.completed`). This is the key fact for P4.4.

---

## 7. Coach server contract (read-only)

| Item | Where |
| :--- | :--- |
| Route table for `:8080` | `server/src/rest.ts` — `healthz`, `auth/login`, `auth/logout`, `me`, `sync/push`, `sync/pull`, `avatar`, `coach`, `coach/messages`, `internal/daily-summary/run` |
| `POST /api/v1/coach` | `server/src/routes/coach.ts` `handleCoach` — body `{ question, history? }` → `{ id, answer, createdAt }` |
| Session token minting | `server/src/auth.ts:37` `createSession` — random token, `token_hash` in `sessions`, bearer checked by `requireUser` |
| `COACH_DAILY_LIMIT` | `server/src/env.ts` `coachDailyLimit` (default 30), enforced in `questionsToday` inside `handleCoach` |
| MCP on `:8081` | `server/src/server.ts` + `server/src/mcp.ts` (`/mcp`, Streamable HTTP JSON-RPC behind `MCP_BEARER_TOKEN`) |
| MCP tools | `server/src/tools.ts` — six read-only tools (`get_athlete_context`, `get_recent_workouts`, `get_exercise_history`, `get_personal_records`, `get_body_weights`, `get_splits`) |

**Confirmed gaps for the Planner (expected — they are Josh's P1–P3):**

- No `POST /api/v1/coach/plan`, `/coach/plan/load`, `/coach/ai-status`,
  `/coach/plans`, `/coach/plans/:id`, `/coach/plans/:id/status`.
- No `workout_plans` table in `server/src/migrate.ts`.
- No per-user *kind-aware* AI lock: `handleCoach` has a module-level
  `inFlight` Set and answers **`429 busy`**, not `409 ai_busy`.
- No `features` object: `GET /api/v1/me` returns `auth.user` only
  (`server/src/routes/auth.ts` `handleMe`; `ServerUser = { id, username, displayName }`).
- `POST /internal/daily-summary/run` still exists (`handleDailySummary`) with
  `kind = 'daily'` messages.

---

## 8. Migrations (read-only)

`server/src/migrate.ts` has **one** idempotent `migrate()`:

1. `CREATE TABLE IF NOT EXISTS` for `users`, `sessions`, `coach_messages`, then
   every table in `SYNC_TABLES`.
2. `ALTER TABLE … ADD COLUMN IF NOT EXISTS` per column from
   `tableColumns(table)` — columns are declared once in `server/src/schema.ts`.
3. One shared sequence `sync_seq_seq` for every synced table, so the pull cursor
   is monotonic across tables.
4. Indexes `${table}_user_sync_idx` and `${table}_user_live_idx`.
5. `grantRoles()`: creates `ph_api` and `ph_coach_ro`, then `GRANT`s.

There are **no numbered migration files and no RLS**. Isolation is enforced two
ways: every query filters `user_id` from the bearer token, and the two roles get
`GRANT`-level access (`ph_api` read/write, `ph_coach_ro` `SELECT` only).
A new `workout_plans` table would follow the same shape: a `CREATE TABLE` block
in `migrate()`, columns in `schema.ts`, and grants for both roles — plus it must
stay **out** of `SYNC_TABLES`, because plans are server-owned.

---

## 9. Sync

**Which tables sync:** the 13 in `SYNCED_TABLE_NAMES` (`src/lib/db.ts`) and the
same list, in push order, in `SYNC_TABLES` (`src/lib/sync/apiTypes.ts`):
profiles, gyms, muscle_groups, set_types, plates, equipment, exercises, splits,
split_days, workouts, workout_exercises, sets, body_weights.
`pr_records`, `outbox` and `meta` never sync.

**Adding a column end-to-end needs five edits:**

1. `src/lib/db-types.ts` — the field.
2. `src/lib/db.ts` — a new `this.version(n).stores({...})` **only if it must be
   indexed**; every store must be re-declared. Current highest is `version(4)`.
3. `server/src/schema.ts` — the column in `TABLE_COLUMNS`.
4. `server/src/migrate.ts` — nothing to edit; `ADD COLUMN IF NOT EXISTS` picks it
   up from `schema.ts`.
5. No mapping edit: `src/lib/sync/rowMapping.ts` copies the whole row.

**Unknown fields:** silently dropped in both directions.
`rowValues` (`server/src/rows.ts`) only writes `writableColumns(table)`, so an
unknown key in a pushed row is ignored (not rejected), and `serialiseRow` only
returns known columns, so an unknown server column never reaches the app. A new
synced column therefore needs both sides, or it will look fine locally and never
arrive.

**Conflict rule:** last-write-wins on `updated_at`, ties accepted by the server
(`server/src/routes/sync.ts`); the engine applies a page and its cursor in one
transaction (`src/lib/sync/engine.ts`).

---

## 10. Settings / feature discovery

- The only startup-style endpoints are `GET /healthz` (no auth) and
  `GET /api/v1/me` (auth). `me()` in `src/lib/sync/serverClient.ts` is typed to
  return `ServerUser` and nothing reads a feature flag anywhere in `src/`.
- There is no cached settings object: each screen reads `meta` with
  `useLiveQuery` (for example `connection` in
  `src/features/coach/components/CoachScreen.tsx`).
- **Conclusion:** `features: { planner: boolean }` has no home today. It needs a
  server field (on `/api/v1/me` is the smallest change) and a client type plus a
  read. Until Josh ships it, the app cannot hide the Planner sub-tab truthfully.

---

## 11. Coach screen and daily check-in

**Screen:** `src/app/coach/page.tsx` (thin client route) → `CoachScreen`
(`src/features/coach/components/CoachScreen.tsx`). Parts: `CoachHeader`,
`CoachThread`, `AskBox`, `HistoryDrawer`, `ThinkingIndicator`, `WelcomeState`.
Tab registration: `src/components/layout/nav-items.ts` (`/coach/`,
`requiresServer`).

**Daily check-in, app side**

| Piece | File:line | Role |
| :--- | :--- | :--- |
| Card | `src/features/coach/components/DailyCheckInCard.tsx` | renders one check-in |
| Rendered by | `src/features/coach/components/CoachThread.tsx:145` | only when a history item of `kind: "daily"` is opened |
| Listed by | `src/features/coach/components/HistoryDrawer.tsx:89,101,106` | title "Daily check-in", `Sun` icon |
| Type | `src/lib/sync/apiTypes.ts:138-145` | `CoachMessage.kind: "question" \| "daily"` |
| Logic | `src/features/coach/logic/conversation.ts:65,169,176` | `ConversationItem.kind`, preview, `toSessionTurn` returns null for daily |
| Barrel | `src/features/coach/index.ts` | exports `DailyCheckInCard` |
| Tests | `src/features/coach/components/CoachScreen.test.tsx:265,272` | drawer grouping with a daily message |

There is **no Dexie table or field** for check-ins and **no per-check-in API
call**: check-ins arrive inside the ordinary `GET /api/v1/coach/messages`
response. Removing the card therefore touches no stored data and no migration.

**Server side (Josh's to remove):** `kind = 'daily'` rows in `coach_messages`
and `POST /internal/daily-summary/run` (`handleDailySummary` in
`server/src/routes/coach.ts`). App-facing check-in-only names to keep or drop:
the `"daily"` member of `CoachMessage.kind` (shared with normal messages, so
narrow it, do not delete the field), and the `daily_limit` error code, which is
about the **question** limit and is **not** a check-in thing.

**Coach concurrency today:** no app-side guard. One `ask` at a time is enforced
only by `waiting` in `CoachScreen`, which is local to the screen. The server has
a per-user `inFlight` Set → `429 busy`. There is no `ai-status` endpoint, no
shared store, and nothing survives a reload.

---

## 12. Recommendations

### 12.1 Exercise tags — recommend **C: default tag map by normalized name + user override**

- The library is user-created (228 exercises on the real backup) with free-text
  names, so **A** (synced columns only) leaves every existing row untagged and
  asks the athlete to hand-tag all of them before the planner works. **B**
  (server-side tag table keyed by exercise id) is better for the engine but every
  new exercise starts unknown until someone tags it, with no default.
- **C** gives a usable default on day one: Josh's engine normalizes the name
  (lower-case, strip punctuation and "barbell"/"db" style noise) and looks it up
  in a table of common movements. An optional override column on `exercises`
  (`movement_pattern TEXT NULL`, synced like any other column) lets an athlete
  correct the rare mismatch without a new endpoint.
- Cost: one nullable column end-to-end (§9's five edits), plus Josh's name map.
  The app never invents a tag: null means "use the map".
- If Josh prefers no Dexie change at all, **B** alone is the second choice and
  the app sends nothing extra. A is not recommended.

### 12.2 Planned sets — recommend **fields on the existing `sets` rows**

- Store each plan set as a normal `WorkoutSet` created up front with
  `completed: false` and the target weight in `weight`; add
  `target_reps_min` and `target_reps_max` (nullable integers).
- Why:
  - P4.4 says "planned-but-not-done sets must never count". That rule is already
    true for `completed: false` in every consumer (§6), so it needs tests, not
    new filters.
  - The live screen, history detail ("Not completed" chip), edit screen, outbox
    and sync all work unchanged.
  - A separate planned-set structure (for example a JSON block list on the
    workout) would need a second rendering path in the live screen and a second
    write path — exactly the "parallel version" ground rule 3 forbids.
- Cost: two columns end-to-end, or one column if `reps` alone holds the target
  minimum. Recommend two so the range survives editing.

### 12.3 What P4 needs from Josh first

1. The six planner endpoints and `workout_plans`.
2. `features.planner` somewhere the app can read (§10).
3. A decision on `409 ai_busy` vs today's `429 busy` (§13).

---

## 13. Risks and open questions for Josh

| # | Risk / question | Why it matters |
| :--- | :--- | :--- |
| 1 | **Planner endpoints do not exist yet.** | P4 cannot be built or checked end to end until P1–P3 land. Until then only the form, busy store and layout can be tested against fakes. |
| 2 | **`features.planner` has no endpoint.** | The brief requires hiding the sub-tab when it is `false`. `/api/v1/me` is the smallest home; confirm the shape (`{ ...user, features: { planner } }`) or name a separate endpoint. |
| 3 | **Unit spelling.** Plan uses `weightUnit: "lb" \| "kg"`; the app and server use `"lbs"`. | The app must convert at the boundary. Confirm `"lb"` is final, and that plan weights arrive in the **athlete's** unit. |
| 4 | **Busy conflict.** Existing coach answers `429 busy`; the brief wants `409 ai_busy` + `activeKind` + `retryAfterSeconds`, plus `GET /api/v1/coach/ai-status`. | P4.0's poll-and-re-enable behaviour depends on the 409 shape. Does `POST /api/v1/coach` also change to 409? |
| 5 | **`plan_id` on the workout.** | The brief leaves this to P0. A synced `workouts.plan_id` column (five edits) versus a local-only mapping (lost on another device). Recommend the synced column so plan adherence can be seen anywhere. |
| 6 | **Unknown exercise ids in a plan.** | If the engine returns an id the athlete does not own (different library, deleted exercise), what should the app do: drop it, show it with "Pick weight", or ask for a swap? Recommend: render it as a plain row without actions and a "not in your library" note. |
| 7 | **`LoadSuggestion[]` is not defined.** | `POST /api/v1/coach/plan/load` takes `{ exercise_ids }`, but the brief gives no field list for the response. P4.3's swap needs at least `exerciseId`, `sets`, `repMin`, `repMax`, `weight`, `weightUnit`, `loadSource`, `loadReason`. |
| 8 | **`completedSets` / `plannedSets` names.** | Optional on `GET /api/v1/coach/plans`. Confirm they are plain integers per plan, and whether a plan with no started workout returns `0` or `null`. |
| 9 | **Rest per block has nowhere to live.** | Plan blocks carry `restSeconds`; `sets` and `workout_exercises` have no rest column and the rest timer stores nothing. Store it on the workout exercise (new column), or drop it in P4.4? |
| 10 | **Tag source for focus.** | The focus enum (`upper`, `lower`, `push`, `pull`, `legs`, `full_body`) is not derivable from the current exercise data (only muscle groups, equipment, weight/cardio). Confirm the engine maps focus using the C map from §12.1, and that the app may send `focus: "auto"` without computing anything. |
| 11 | **Check-in removal and the shared message type.** | `CoachMessage.kind` is shared by normal questions. P0.5 will keep `kind` and remove only the `"daily"` branch and the card. Confirm this is what "remove the check-in" means app-side. |
| 12 | **`ui/coach-redesign` does not exist.** | The brief's P4 gate names it; `origin` has `ui-redesign` instead. Coach sub-tabs (P4.1) land on `v4-planner`, which already contains the coach redesign commits. Confirm no separate merge is pending. |

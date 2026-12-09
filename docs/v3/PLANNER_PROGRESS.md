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

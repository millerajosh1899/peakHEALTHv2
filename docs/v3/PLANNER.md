# peakHEALTH — Workout Planner (app side)

How the planner works in `src/`, which server calls it makes, and what it does
when a call fails. The contract is `docs/v3/PLANNER_BRIEF.md`; the running log,
including open points for Josh, is `docs/v3/PLANNER_PROGRESS.md`.

## Where it lives

- **Coach tab → Planner sub-tab.** Same screen as the coach chat, one segmented
  control at the top. `/coach/?tab=planner` opens it directly, and the last
  sub-tab is remembered for the session.
- The tab is always built. Settings → **Appearance → Show Coach and Planner**
  hides it (`meta.coachEnabled`, per device, on by default).
- No other entry point in the app. The one shortcut is the chat chip below.

## App flow

1. **Ask.** Time chips 20/30/45/60/75/90 or **Other** (15–120), focus, energy, an
   optional *Avoid* list (this athlete's exercises plus 8 movement words) and a
   200-character note. The last request is remembered in `localStorage`.
2. **Build.** `POST /api/v1/coach/plan`. The plan replaces any draft and is saved
   in Dexie's `meta` table, so a reload or a sub-tab switch keeps it.
3. **Review.** Title, "44 of 45 min", source badge, warnings, collapsible *Why
   this plan*, superset brackets, a load-source chip per exercise, and details
   (why, load reason, last performance, estimated e1RM).
4. **Edit.** Sets and weight steppers work on the draft. **Swap** asks
   `POST /api/v1/coach/plan/load` for the replacement's numbers. **Remove** and
   **Rebuild** change the same draft.
5. **Start.** `startWorkoutFromPlan` creates a normal workout with
   `workouts.plan_id`, one `workout_exercises` row per exercise (superset members
   share an id) and one `sets` row per planned set. Then
   `POST /api/v1/coach/plans/:id/status` `{ status: 'started', workout_id }`.
6. **Finish.** The live workout's Finish button sends
   `{ status: 'completed' }` for the plan, fire-and-forget with one retry. A
   local-only device sends nothing.
7. **Recent plans.** `GET /api/v1/coach/plans` lists title, date, minutes, status
   and — when the server sends `completedSets` and `plannedSets` — "12 of 15 sets
   done". The app never computes adherence.

## Planned sets

A planned set is an ordinary `sets` row with `completed: false`, `completed_at:
null`, `target_reps_min`/`target_reps_max`, and the plan's minimum as `reps`. The
live screen shows **Target 8–10 reps** and the athlete edits the actual value.

Every consumer already ignores an uncompleted set, so a planned set counts in
nothing — not history totals, PRs, volume or analytics — until it is ticked.
`src/features/workout/planStart.test.ts` and the PR/analytics suites prove this.

Plan weights arrive as `lb` or `kg` and are converted once, at the boundary, to
the app's stored unit (lbs). The preview and the steppers then work in the
athlete's display unit.

## Server calls

| Call | When | If it fails |
| :--- | :--- | :--- |
| `POST /api/v1/coach/plan` | Build | The error line names the reason; the draft and form stay as they were. |
| `POST /api/v1/coach/plan/load` | Swap | The exercise is swapped with **Pick weight** and no numbers. |
| `GET /api/v1/coach/plans` | Planner opens, after a build, after a status change | The recent list shows "Loading…", then nothing. The form still works. |
| `GET /api/v1/coach/plans/:id` | Not called yet; opening an old plan is not built. | — |
| `POST /api/v1/coach/plans/:id/status` | Start, Discard, Finish | Start and Discard are fire-and-forget; Finish retries once, then stops. |
| `GET /api/v1/coach/ai-status` | After a `409`, on mount, on return to the foreground | Polling stops after 2 minutes; the lock clears locally. |

Error codes the app maps: `ai_busy`, `planner_disabled`, `planner_limit`,
`not_enough_data`, `unauthorized`, `rate_limited`, `busy`, `bad_request`,
`coach_*`. The server's own `message` is shown when it sends one.

## Shared AI-busy state

The server answers one AI request at a time. `src/lib/aiBusy.ts` holds one lock
for both sub-tabs:

- Set before a coach question or a plan build; cleared when that request settles.
- Mirrored to `sessionStorage`, so a reload mid-request still shows busy.
- Reconciled with `GET /api/v1/coach/ai-status` on mount and when the app returns
  to the foreground; an entry older than 120 s is treated as stale.
- On `409 ai_busy` the other side's notice appears ("Coach is answering — you can
  build a plan when it finishes.") and its submit is disabled. The app polls
  `ai-status` every 5 s, max 2 min, and re-enables when free. It never resubmits.
- There is no Cancel that frees the lock: switching tabs, reading history and
  editing the form still work while busy.

## Chat shortcut

Typing "plan me 40 minutes" (or "plan 1 hour", "plan 30 min") in the coach chat
shows a chip **Build a 40-min plan** above the composer. Picking it writes the
minutes into the remembered request and opens the Planner with them chosen. It
never sends the question to the coach and never builds a plan by itself.
A message with no length, or a length outside 15–120, shows no chip.

## What the athlete sees when things fail

| Situation | What happens |
| :--- | :--- |
| Offline | **Build plan** is disabled with "Planning needs a connection. You can still start a workout manually." |
| No server signed in | The Planner, like Coach, shows its not-connected state and points at Settings. |
| `not_enough_data` | The server's own message, else "Not enough history to build a plan yet." |
| `planner_disabled` | "Planning is turned off on your server." |
| `planner_limit` | "You've reached today's plan limit. Try again tomorrow." |
| AI busy | The notice above the form, submit disabled, polling as above. |

## Checks

```bash
npm run lint        # eslint, including the React Compiler rules
npx tsc --noEmit    # types
npm test            # vitest: all suites
npm run build       # next build (static export)
```

Planner tests: `src/features/planner/logic/*.test.ts`,
`src/features/planner/components/PlannerPanel.test.tsx`,
`src/features/planner/completePlan.test.ts`,
`src/features/coach/components/CoachTabs.test.tsx`,
`src/features/workout/planStart.test.ts`.

`server/` is out of scope for these changes. The server work still owed is listed
in `docs/v3/PLANNER_PROGRESS.md` under *What Josh must add*.

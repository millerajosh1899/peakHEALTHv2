# peakHEALTH — Workout Planner: Freebuff Agent Brief

**For:** Freebuff CLI (coding agent) · **Owner:** Josh Miller · **Version:** 1.3 · **Date:** Dec 8, 2026  
**Repo:** `millerajosh1899/peakHEALTHv2` · **Branch:** `feature/workout-planner` (created from `master`)  
**Save this file in the repo as:** `docs/v3/PLANNER_BRIEF.md`

---

## 0. Read this first

**v1.3 changes:**
1. **Freebuff owns app/PWA code only** (`src/`, Dexie, sync, UI, root tests, and `docs/v3/`).
2. **Josh owns `server/`** (implemented live via copy-pasteable code), plus `/srv/peakhealth/` and n8n.
3. `POST /api/v1/coach/plan/load` (exercise swap loads) moved to Josh's server work so Freebuff never edits `server/`.
4. Optional `completedSets/plannedSets` adherence on `GET /api/v1/coach/plans` is Josh's server work; Freebuff renders it if present.
5. Base branch is `master` (not `main`). Merge or drop `ui/coach-redesign` before starting **P4**.
6. Daily AI check-in is removed (**P0.5**, app side only for Freebuff).
7. Only **one AI request per user at a time** — Coach chat *or* Planner — enforced on the server and in the app (**P4.0**).
8. Coach and Planner are **two sub-tabs inside the Coach tab** (**P4.1**).

You are adding the **app side** of a Workout Planner to `peakHEALTH`. The athlete says how much time they have, previews a plan built by Josh's API from their own history, optionally swaps/removes exercises, and taps **Start workout** to log it through the normal workout flow.

### 0.1 Ownership boundary

| Area | Owner | Notes |
| :--- | :--- | :--- |
| App code (`src/`: screens, Dexie, sync payloads, root tests) | **Freebuff** | Primary scope |
| Docs (`docs/v3/PLANNER_DISCOVERY.md`, `PLANNER_PROGRESS.md`, `PLANNER.md`) | **Freebuff** | Keep concise and factual |
| `server/` (planning engine, endpoints, MCP tools, migrations, `server/` tests) | **Josh** | **Read-only for Freebuff** |
| `/srv/peakhealth/` (`compose.yaml`, `.env`, Docker, Cloudflare, backups) | **Josh** | Never create or edit |
| n8n workflows, Gemini settings, Planner system prompt | **Josh** | Out of scope for Freebuff |

> **Hard boundary:** Never create, edit, or delete files under `server/`. Read `server/` only to verify request/response shapes. If an app task needs a server change, stop and list the exact endpoint or field gap in `docs/v3/PLANNER_PROGRESS.md`.

### 0.2 Architecture in one sentence

**Josh's API sets every number (reps, weight, rest, time) and validates every plan; the app collects the request, enforces the shared AI-busy state, renders the preview, and turns it into a normal workout.**

```text
Phone: Coach tab -> Planner sub-tab (form)
  | POST /api/v1/coach/plan  { minutes, focus, energy, avoid, note }
  v
Josh's API (:8080)
  - auth + daily limit + feature flags + per-user AI lock
  - deterministic engine + optional n8n AI exercise selection
  - saves to workout_plans, returns { plan, warnings }
  v
Phone: Plan preview -> swap/remove -> Start workout
  -> normal workout screen with planned sets -> normal sync
```

### 0.3 Ground rules (apply to every Freebuff phase)

1. **One phase per chat.** Read `docs/v3/PLANNER_PROGRESS.md` at the start of every chat; update it at the end (what changed, root test counts, server gaps if any, open questions).
2. **Gate between phases.** Do not start a phase until the previous one is committed and `npm test && npm run build` pass at the repo root.
3. **Follow existing patterns.** Re-use the existing API client, auth state, sync engine, Dexie schema versioning, navigation, and UI components. Do not build parallel versions.
4. **No new dependencies** (`npm` packages) without asking Josh first and explaining why.
5. **Never log** passwords, bearer tokens, session tokens, or webhook secrets.
6. **Never invent plan numbers in the app.** Weights, rep ranges, rest times, and duration estimates come from Josh's API (except explicit user stepper edits in preview).
7. **Feature flags:** hide the Planner sub-tab completely when `features.planner` is `false`.
8. **Commit at the end of each numbered step** with a message like `planner P4.1: coach sub-tabs`.
9. **Stop on conflicts.** If anything here conflicts with the repo, stop and record the conflict in `docs/v3/PLANNER_PROGRESS.md` instead of guessing.
10. **Before P4:** confirm `ui/coach-redesign` is either merged into `master` or dropped so it does not collide with `P4.1`.

---

## 1. Phase P0 — Discovery (no code changes)

**Goal:** confirm how the app works today (reading `server/` read-only where needed) so app work and Josh's `server/` work line up. Write findings to `docs/v3/PLANNER_DISCOVERY.md`. **Do not modify any other file** (except creating `docs/v3/PLANNER_PROGRESS.md`).

Answer each question with file paths and short code references:

1. **Exercise model.** Where are exercises defined (Dexie table, server table, built-in list, user-created)? What fields exist? Is there anything resembling muscle group, movement pattern, equipment, or compound/isolation? Is the exercise id stable across devices?
2. **Workout and set model.** Fields on workouts and sets (client and server). Is there a concept of a planned / not-yet-completed set, target reps, target weight, warm-up flag, RPE or RIR, rest time, superset/group id? How is "set completed" represented?
3. **Workout timing.** Do workouts store start and end times?
4. **Units.** How weights are stored (always lb? always kg? per-row unit?). Where `weightUnit` comes from.
5. **Workout UI.** Which screen/component runs an active workout? How does it create a workout and add exercises/sets? Does it support supersets/grouping? Can it open with pre-filled sets?
6. **Analytics/PR code.** Which functions compute PRs, e1RM, and volume in `src/`? How do they filter out uncompleted sets?
7. **Coach server contract (read-only).** Where in `server/` are `POST /api/v1/coach`, session-token minting, `COACH_DAILY_LIMIT`, and the `:8081` MCP server implemented? Confirm exact request/response shapes.
8. **Migrations (read-only).** File naming, runner behavior, and RLS pattern in `server/` so Josh's `workout_plans` migration matches.
9. **Sync.** Which tables sync, how a new column is added end-to-end (Dexie version bump, push/pull mapping, conflict rules), and what happens to unknown fields.
10. **Settings / feature discovery.** Is there a startup endpoint (e.g. `/api/v1/me`) where `features: { planner: boolean }` can be returned and read by the app?
11. **Coach screen and daily check-in.** Which component renders the Coach tab and its chat? Where is the daily check-in card rendered, and what app files/Dexie fields/API calls exist only for check-ins? Does Coach chat have a concurrency guard today?

End `docs/v3/PLANNER_DISCOVERY.md` with:
- **Recommended data approach for exercise tags** (A: synced columns on exercises; B: server-side tag table keyed by exercise id; C: default tag map by normalized name + user overrides). Recommend one and say why.
- **Recommended approach for planned sets** (new fields on sets vs. separate planned-set structure inside the workout).
- **Risks and open questions for Josh.**

**Acceptance:** `docs/v3/PLANNER_DISCOVERY.md` exists, all 11 questions answered, recommendations made, zero `server/` or `src/` edits.

**Kickoff prompt (paste into Freebuff):**
```text
Read docs/v3/PLANNER_BRIEF.md fully. Do Phase P0 (Discovery) only. Never edit server/. Do not modify any file except creating docs/v3/PLANNER_DISCOVERY.md and docs/v3/PLANNER_PROGRESS.md. Answer all 11 questions with file paths (reading server/ read-only where needed), then give the three recommendations and the risks list. Stop when done and summarize.
```

> **Josh reviews P0 before P0.5/P4.** Josh writes binding decisions at the top of `docs/v3/PLANNER_DISCOVERY.md` under `## Decisions (Josh)`.

---

## 2. Phase P0.5 — Remove the daily AI check-in (app side only)

**Goal:** remove the unused daily check-in UI and client plumbing from `src/`. Josh removes `POST /internal/daily-summary/run` and server code separately. (No n8n daily check-in workflow exists.)

1. **App UI:** remove the check-in card from the Coach screen.
2. **Client code & Dexie:** remove check-in-only helpers, API calls, and unused client references. Do **not** break existing local data migration.
3. **Coach chat:** leave normal Coach chat working unchanged.
4. **Handoff notes:** list any check-in-only server fields/tables or env vars noticed during discovery in `docs/v3/PLANNER_PROGRESS.md` for Josh.
5. **Docs:** update app-facing check-in mentions where relevant.

**Acceptance:** `grep -ri "daily-summary\|dailySummary\|check-in" src` returns only intentional matches (listed in `PLANNER_PROGRESS.md`); Coach chat tests pass; root `npm test && npm run build` pass; `server/` untouched.

**Kickoff prompt (paste into Freebuff):**
```text
Read docs/v3/PLANNER_BRIEF.md and docs/v3/PLANNER_PROGRESS.md. Do Phase P0.5 only (app side): remove the daily AI check-in card, client calls, and check-in-only code from src/. Never edit server/, compose.yaml, or .env. Run npm test && npm run build at the repo root, update PLANNER_PROGRESS.md, commit, then stop.
```

---

## 3. API contract Josh implements (reference for P4 & P5)

Josh implements **P1–P3** (planning engine, `workout_plans` migration, per-user AI lock, and the **7** read-only MCP planner tools) live outside Freebuff. Target these contracts:

- Startup/feature flag: `features.planner: boolean`
- `GET /api/v1/coach/ai-status` -> `{ busy: boolean, activeKind: 'coach' | 'planner' | null, startedAt: string | null }`
- `POST /api/v1/coach` and `POST /api/v1/coach/plan` -> may return HTTP `409` with `{ error: 'ai_busy', activeKind: 'coach' | 'planner', retryAfterSeconds: number }`
- `POST /api/v1/coach/plan` body: `{ minutes: number, focus: 'auto' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'full_body', energy: 'low' | 'normal' | 'high', avoid: string[], note?: string }` -> `{ plan: Plan, warnings: string[] }`
- `POST /api/v1/coach/plan` errors: `403 planner_disabled`, `429 planner_limit`, `422 not_enough_data` (show server message)
- `GET /api/v1/coach/plans?limit=10` -> recent plans (`id`, `created_at`, `status`, `title`, `source`, `estimated_minutes`, plus optional `completedSets`, `plannedSets`)
- `GET /api/v1/coach/plans/:id` -> one plan
- `POST /api/v1/coach/plans/:id/status` -> `{ status: 'started' | 'completed' | 'discarded', workout_id?: string }`
- `POST /api/v1/coach/plan/load` -> `{ exercise_ids: string[] }` -> `LoadSuggestion[]` (for swaps)

```ts
interface Plan {
  id: string;
  createdAt: string;
  source: 'ai' | 'engine';
  title: string;
  focusSummary: string;
  rationale: string;
  nextStep: string;
  estimatedMinutes: number;
  request: {
    minutes: number;
    focus: 'auto' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'full_body';
    energy: 'low' | 'normal' | 'high';
    avoid: string[];
    note?: string;
  };
  blocks: Array<{
    kind: 'single' | 'superset';
    restSeconds: number;
    estimatedMinutes: number;
    exercises: Array<{
      exerciseId: string;
      exerciseName: string;
      role: 'primary' | 'accessory' | 'isolation';
      sets: number;
      repMin: number;
      repMax: number;
      weight: number | null;
      weightUnit: 'lb' | 'kg';
      loadSource: 'progression' | 'repeat' | 'deload_after_gap' | 'athlete_choice' | 'bodyweight';
      loadReason: string;
      why: string;
      lastPerformance: { date: string; summary: string } | null;
      e1rmEstimate: number | null;
    }>;
  }>;
}
```

---

## 4. Phase P4 — App: request, preview, start workout (`src/` only)

Use the existing design system, components, navigation, and state patterns. Mobile-first; must work as the installed PWA.

### P4.0 Shared AI-busy state (do this first)

One app-wide store used by both sub-tabs:

```ts
type AiActivity = {
  kind: 'coach' | 'planner';
  startedAt: number;
  requestKey: string;
} | null;
```

- Set **before** sending a Coach message or an AI plan request; clear when that request settles (success, error, or `409`). Clear only if `requestKey` matches.
- Persist to `sessionStorage` so a reload mid-request still shows busy. On app start (and returning to foreground), if a stored activity exists, call `GET /api/v1/coach/ai-status`; clear if not busy. Treat entries older than `120 s` as stale and clear.
- **While busy, the other sub-tab cannot submit:** disable its submit button and show a one-line notice (e.g. *"Coach is answering — you can build a plan when it finishes."* / *"Building your plan — you can chat when it's done."*). Switching tabs, reading history, and editing the form still work.
- In-flight requests keep running across sub-tab switches; results land in their own tab with a small activity dot on the tab label until viewed.
- On `409 ai_busy` from either endpoint: set busy state to `activeKind`, show the notice, poll `ai-status` every `5 s` (max `2 min`), and re-enable when free. Do not auto-resubmit.
- **No Cancel that frees the server lock early:** any Cancel action only hides the spinner; submission stays disabled until `ai-status` reports free.
- Still set/clear busy around fast `source: 'engine'` responses for consistent UI behavior.

### P4.1 Coach tab layout (sub-tabs)

- Add a top segmented control / sub-tabs inside the existing Coach bottom-nav tab: **Coach** and **Planner**.
- Hide the **Planner** sub-tab completely when `features.planner` is `false`.
- Remember the last selected sub-tab for the session. Support deep linking (e.g. `/coach?tab=planner`) for **P5**.
- No Planner entry points elsewhere in the app in this version.
- **Offline:** disable **Build plan** with helper text *"Planning needs a connection. You can still start a workout manually."*

### P4.2 Planner request form (top of Planner sub-tab)

- **Time:** chips `20 / 30 / 45 / 60 / 75 / 90` min + **Other** (`15–120`). Default = last-used value, else `45`.
- **Focus:** `Auto` (default) · `Upper` · `Lower` · `Push` · `Pull` · `Legs` · `Full body`.
- **Energy:** `Low` · `Normal` (default) · `High`.
- **Avoid (optional):** searchable multi-select of exercises and movement patterns.
- **Note (optional):** single line, max `200` chars, placeholder *"e.g. gym is busy, no barbell"*.
- **Build plan** button (disabled while shared AI-busy state is set). Loading text: *"Building your plan... this can take up to a minute."* Remember the last request in `localStorage`.
- Below the form: most recent draft plan (from Dexie) plus recent plans from `GET /api/v1/coach/plans`.

### P4.3 Plan preview (inside Planner sub-tab)

- Header: title, `estimatedMinutes` vs. requested (e.g. *"44 of 45 min"*), source badge (**Coach plan** for `ai`, **Standard plan** for `engine`), and any warnings.
- Collapsible **Why this plan** showing `rationale` and `nextStep`.
- Block list: show a bracket labeled `Superset A` (etc.) for supersets. Each exercise row shows name, `sets x repMin-repMax`, weight (or *"Pick weight"* / *"Bodyweight"*), load-source chip (**From history** = `progression`/`repeat`, **Eased back** = `deload_after_gap`, **Your choice** = `athlete_choice`), and expandable details (`why`, `loadReason`, `lastPerformance`, `e1rmEstimate` labeled *"estimated"*).
- Per-exercise actions:
  - **Swap:** picker of exercises with the same movement pattern (sorted by most recent); fetch numbers from `POST /api/v1/coach/plan/load`, falling back to *"Pick weight"* if that call fails.
  - **Remove**
  - Editable sets/weight steppers.
- Footer: **Start workout** (primary), **Rebuild** (re-opens form with same values), **Discard**.
- Status calls: Start -> `POST /api/v1/coach/plans/:id/status` `{ status: 'started', workout_id }`; Discard -> `{ status: 'discarded' }`. Queue via outbox/retry if present, else fire-and-forget with one retry.

### P4.4 Start workout with planned sets

Follow Josh's `P0` decisions in `docs/v3/PLANNER_DISCOVERY.md`:
- Create a normal workout through the existing workout-creation path (Dexie + outbox + sync work as today).
- Each planned set shows target rep range and weight; athlete confirms or edits actuals and marks it done.
- **Planned-but-not-done sets must never count** in history, PRs, volume, analytics, or coach views. Add tests proving this.
- Preserve superset grouping if supported; otherwise list consecutively with a `Superset A` label.
- Store `plan_id` on the workout if `P0` chose a synced field; otherwise keep a local mapping only.

### P4.5 Tests

- Mutual exclusion: pending Coach disables Planner submit with notice (and vice versa); tab switch preserves result; clears on success/error/`409`; `409` polls `ai-status` and re-enables; stale `sessionStorage` cleared.
- Sub-tabs: hidden when `features.planner` is `false`; session memory; `/coach?tab=planner` deep link.
- Form, preview (all `loadSource` states, swap including `/plan/load` failure fallback, remove), offline disabled state, and start workout (analytics/PRs ignore undone planned sets).

**Acceptance:** full app flow works against Josh's API (`PLANNER_AI_ENABLED=false` or `true`); root `npm test && npm run build` pass; `server/` untouched.

**Kickoff prompt (paste into Freebuff):**
```text
Read docs/v3/PLANNER_BRIEF.md, docs/v3/PLANNER_DISCOVERY.md (Decisions), and docs/v3/PLANNER_PROGRESS.md. Do Phase P4 only (src/ and tests only), steps P4.0 to P4.5 in order, committing after each step. Never edit server/. Use existing components, navigation, Dexie, and sync patterns. Planned-but-not-done sets must not count in analytics, PRs, or history. Run npm test && npm run build at the repo root, update PLANNER_PROGRESS.md, then stop.
```

---

## 5. Phase P5 — Feedback loop, chat entry, docs (`src/` & `docs/` only)

1. **Planned vs. actual:** when a workout created from a plan finishes, send `POST /api/v1/coach/plans/:id/status` `{ status: 'completed' }`.
2. **Plan adherence display:** if `GET /api/v1/coach/plans` returns `completedSets` and `plannedSets`, display them in the recent-plans list (do not compute them server-side; Josh owns `server/`).
3. **Coach chat entry point:** when the athlete types a message asking for a plan (`"plan"` + minutes, e.g. *"plan me 40 minutes"*), show a suggestion chip **"Build a 40-min plan"** that switches to Planner pre-filled. Do not auto-call Planner or auto-send to Coach.
4. **Docs:** write `docs/v3/PLANNER.md` covering app flow, endpoints consumed, fallback UX, shared AI-busy behavior, and root test commands.
5. **Final pass:** remove dead app code and update `docs/v3/PLANNER_PROGRESS.md` with `"Ready for Josh's merge & phone check"`.

**Acceptance:** root `npm test && npm run build` pass; `server/` untouched.

**Kickoff prompt (paste into Freebuff):**
```text
Read docs/v3/PLANNER_BRIEF.md and docs/v3/PLANNER_PROGRESS.md. Do Phase P5 only, items 1 to 5. Never edit server/. Run npm test && npm run build at the repo root, update PLANNER_PROGRESS.md with a final summary, then stop.
```

---

## 6. Definition of done (Freebuff scope)

- [ ] Zero files created, modified, or deleted under `server/`.
- [ ] Daily check-in card and check-in-only client code removed (**P0.5**); Coach chat unaffected.
- [ ] Coach and Planner appear as sub-tabs inside Coach; Planner hidden when `features.planner` is `false`.
- [ ] Shared AI-busy state blocks the other sub-tab's submit, survives reload, and handles `409 ai_busy`.
- [ ] Preview shows real API numbers, swap/remove/steppers work, and fallback/error messages render cleanly.
- [ ] Planned-but-not-done sets never appear in PRs, analytics, or history totals.
- [ ] `npm test && npm run build` pass at the repo root.

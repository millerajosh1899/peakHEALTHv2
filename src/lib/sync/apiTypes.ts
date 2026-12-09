/**
 * The peakHEALTH home-server API contract, as types (v3 brief §2).
 *
 * This module is pure: no `fetch`, no Dexie, no React. It mirrors what the
 * server promises, so every request and response in the app is typed from one
 * place. `serverClient.ts` is the only thing that turns these into calls.
 *
 * Rows are deliberately `Record<string, unknown>` rather than the Dexie row
 * types: the wire format is the server's contract, and the app's rows already
 * use the same snake_case column names (there is no camelCase mapping — see
 * `docs/v3/DISCOVERY.md` §5).
 */

/** Synced tables, in the order a push must use (foreign-key order). */
export const SYNC_TABLES = [
  "profiles",
  "gyms",
  "muscle_groups",
  "set_types",
  "plates",
  "equipment",
  "exercises",
  "splits",
  "split_days",
  "workouts",
  "workout_exercises",
  "sets",
  "body_weights",
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

/** The most changes one `POST /api/v1/sync/push` may carry. */
export const PUSH_MAX_CHANGES = 200;

/** `GET /api/v1/sync/pull` defaults and ceiling. */
export const PULL_DEFAULT_LIMIT = 500;
export const PULL_MAX_LIMIT = 1000;

/** `POST /api/v1/coach` limits. */
export const COACH_MAX_QUESTION = 1000;
export const COACH_MAX_HISTORY = 6;
export const COACH_MAX_HISTORY_TEXT = 2000;
export const COACH_DEFAULT_MESSAGE_LIMIT = 20;
export const COACH_MAX_MESSAGE_LIMIT = 50;

/** `PUT /api/v1/avatar` limits. */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AvatarContentType = (typeof AVATAR_CONTENT_TYPES)[number];

/**
 * Feature switches the server can return on `GET /api/v1/me` (planner P4.1).
 *
 * `planner: false` hides the Planner sub-tab. A missing object means the server
 * has not shipped the flag yet, and the sub-tab is treated as available.
 */
export interface ServerFeatures {
  planner?: boolean;
}

/** The user object the server returns for sign-in and `GET /api/v1/me`. */
export interface ServerUser {
  id: string;
  username: string;
  displayName: string;
  /** Planner P4.1 feature switches; absent on a server that predates them. */
  features?: ServerFeatures;
}

/** `GET /healthz` (no auth). */
export interface HealthResponse {
  ok: boolean;
  db: boolean;
  version: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: ServerUser;
}

/** One row queued for push: its table plus the full server-shaped row. */
export interface SyncChange {
  table: SyncTable | string;
  row: Record<string, unknown>;
}

export interface PushRequest {
  changes: SyncChange[];
}

export interface RejectedChange {
  id: string;
  table: string;
  reason: string;
}

/**
 * Push outcome categories.
 *
 * - `accepted` — saved; drop the outbox entry.
 * - `stale` — the server had a newer `updated_at`; drop it, the next pull wins.
 * - `rejected` — invalid row; drop it and record a sync issue.
 *
 * Anything not listed in any array must stay in the outbox for the next run.
 */
export interface PushResponse {
  accepted: string[];
  stale: string[];
  rejected: RejectedChange[];
}

export interface PullResponse {
  changes: SyncChange[];
  /** Opaque, increasing, never derived from a timestamp. */
  nextCursor: number;
  hasMore: boolean;
}

export interface AvatarUploadResponse {
  avatarVersion: number;
}

export type CoachRole = "user" | "coach";

export interface CoachTurn {
  role: CoachRole;
  /** Plain text, at most `COACH_MAX_HISTORY_TEXT` characters. */
  text: string;
}

export interface CoachRequest {
  question: string;
  history?: CoachTurn[];
}

export interface CoachResponse {
  id: string;
  /** Plain text — the app never renders markdown. */
  answer: string;
  createdAt: string;
}

/**
 * A stored coach message: a question the user asked, or a server daily check-in.
 * P0.5 removes the app's check-in UI; `kind: "daily"` stays in the type until
 * Josh removes those rows server-side, and the app drops them at the boundary.
 */
export interface CoachMessage {
  id: string;
  kind: "question" | "daily";
  question: string;
  answer: string | null;
  error: string | null;
  createdAt: string;
}

// ------------------------------------------------------------ workout planner

/** `focus` values `POST /api/v1/coach/plan` accepts. */
export type PlanFocus =
  | "auto"
  | "upper"
  | "lower"
  | "push"
  | "pull"
  | "legs"
  | "full_body";

export type PlanEnergy = "low" | "normal" | "high";

/** Why the server chose a weight (brief §3). */
export type PlanLoadSource =
  | "progression"
  | "repeat"
  | "deload_after_gap"
  | "athlete_choice"
  | "bodyweight";

export type PlanRole = "primary" | "accessory" | "isolation";

/** The `POST /api/v1/coach/plan` request body. */
export interface PlanRequest {
  minutes: number;
  focus: PlanFocus;
  energy: PlanEnergy;
  avoid: string[];
  note?: string;
}

export interface PlanExercise {
  exerciseId: string;
  exerciseName: string;
  role: PlanRole;
  sets: number;
  repMin: number;
  repMax: number;
  weight: number | null;
  /** The contract says `lb`; the app stores and shows `lbs`. */
  weightUnit: "lb" | "kg";
  loadSource: PlanLoadSource;
  loadReason: string;
  why: string;
  lastPerformance: { date: string; summary: string } | null;
  e1rmEstimate: number | null;
}

export interface PlanBlock {
  kind: "single" | "superset";
  restSeconds: number;
  estimatedMinutes: number;
  exercises: PlanExercise[];
}

export interface Plan {
  id: string;
  createdAt: string;
  source: "ai" | "engine";
  title: string;
  focusSummary: string;
  rationale: string;
  nextStep: string;
  estimatedMinutes: number;
  request: PlanRequest;
  blocks: PlanBlock[];
}

export interface PlanResponse {
  plan: Plan;
  warnings: string[];
}

/** `GET /api/v1/coach/ai-status` — the shared AI lock. */
export interface AiStatus {
  busy: boolean;
  activeKind: "coach" | "planner" | null;
  startedAt: string | null;
}

export type PlanStatus = "draft" | "started" | "completed" | "discarded";

/** One row of `GET /api/v1/coach/plans`. */
export interface PlanSummary {
  id: string;
  created_at: string;
  status: PlanStatus;
  title: string;
  source: "ai" | "engine";
  estimated_minutes: number;
  /** Optional adherence numbers; Josh owns them (brief §5.2). */
  completedSets?: number | null;
  plannedSets?: number | null;
}

/** One row of `POST /api/v1/coach/plan/load` (a swap's numbers). */
export interface LoadSuggestion {
  exerciseId: string;
  exerciseName?: string;
  sets: number;
  repMin: number;
  repMax: number;
  weight: number | null;
  weightUnit: "lb" | "kg";
  loadSource: PlanLoadSource;
  loadReason: string;
}

/** `POST /api/v1/coach/plans/:id/status` body. */
export interface PlanStatusRequest {
  status: "started" | "completed" | "discarded";
  workout_id?: string;
}

/** The `error` strings the contract defines. Anything else is unexpected. */
export type ApiErrorCode =
  | "unauthorized"
  | "invalid_credentials"
  | "rate_limited"
  | "bad_request"
  | "too_large"
  | "bad_image"
  | "not_found"
  | "busy"
  | "daily_limit"
  | "coach_failed"
  | "coach_unavailable"
  | "coach_timeout"
  | "ai_busy"
  | "planner_disabled"
  | "planner_limit"
  | "not_enough_data";

/** Every error response body is `{"error": "<code>"}`. */
export interface ApiErrorBody {
  error: string;
}

/** Narrow an unknown `/healthz` body to the shape the app expects. */
export function isHealthResponse(value: unknown): value is HealthResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<HealthResponse>;
  return (
    typeof candidate.ok === "boolean" &&
    typeof candidate.db === "boolean" &&
    typeof candidate.version === "string"
  );
}

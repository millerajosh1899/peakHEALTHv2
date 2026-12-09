/**
 * Row types for the local database (§5).
 *
 * Kept separate from `db.ts` so the Dexie class file stays small and so feature
 * `types.ts` files can re-export entity types without importing the database
 * instance.
 */

/**
 * 0 = live, 1 = soft-deleted.
 *
 * AD-2 stores deletes as `deleted_at` timestamps, but IndexedDB **cannot index
 * `null`**, so "all live rows" has always been a full predicate scan. This flag is
 * the indexable mirror of `deleted_at`: both are kept in lock-step, and queries
 * that want live rows use `where("deleted").equals(0)`.
 */
export type DeletedFlag = 0 | 1;

/** Every synced table carries this envelope (§5). */
export interface BaseRow {
  id: string;
  /** `'local'` until the user signs in, then rewritten to the auth uid (AD-1). */
  user_id: string;
  created_at: string;
  updated_at: string;
  /** Soft delete (AD-2). All queries filter `deleted_at IS NULL`. */
  deleted_at: string | null;
  /** Indexable mirror of `deleted_at`; see `DeletedFlag`. */
  deleted: DeletedFlag;
}

export type WeightUnit = "lbs" | "kg";
export type ThemeMode = "light" | "dark" | "system";
export type NavOrientation = "side" | "bottom";
export type AccentName =
  | "indigo"
  | "violet"
  | "emerald"
  | "teal"
  | "amber"
  | "orange"
  | "rose"
  | "sky";
export type Gender = "male" | "female" | "other" | "prefer_not";
export type ExerciseType = "weight" | "cardio";
/** AD-11: per-side plate entry, or a total that includes the bar. */
export type PlateMode = "per_side" | "total";
export type WorkoutStatus = "active" | "paused" | "completed";

/**
 * Stored on a set as JSON. `plates` maps a plate weight (as a string, because
 * JSON object keys are strings) to the count on ONE side.
 */
export interface PlateConfig {
  bar: number;
  mode: PlateMode;
  plates: Record<string, number>;
}

export interface Profile extends BaseRow {
  username: string;
  avatar_url: string | null;
  dob: string | null;
  gender: Gender;
  weight_unit: WeightUnit;
  theme_mode: ThemeMode;
  accent: AccentName;
  nav_orientation: NavOrientation;
  last_gym_id: string | null;
}

export interface Gym extends BaseRow {
  name: string;
}

export interface Equipment extends BaseRow {
  name: string;
  /** Empty array means "available at all gyms", which is the default (§5). */
  gym_ids: string[];
}

export interface MuscleGroup extends BaseRow {
  name: string;
}

export interface SetType extends BaseRow {
  name: string;
  /** AD-11: only types with this true can produce a PR. */
  counts_for_prs: boolean;
  sort_order: number;
}

export interface Plate extends BaseRow {
  weight: number;
  /** Plates have their own unit, independent of the profile (§5, AD-7). */
  unit: WeightUnit;
}

export interface Exercise extends BaseRow {
  name: string;
  type: ExerciseType;
  equipment_id: string | null;
  muscle_group_ids: string[];
  notes: string;
  plate_calc_enabled: boolean;
  bar_weight: number;
  plate_mode: PlateMode;
}

export interface Split extends BaseRow {
  name: string;
  /** At most one active split per user (AD-11, enforced in the repo). */
  is_active: boolean;
}

export interface SplitDay extends BaseRow {
  split_id: string;
  name: string;
  position: number;
  muscle_group_ids: string[];
}

export interface Workout extends BaseRow {
  title: string;
  status: WorkoutStatus;
  started_at: string;
  ended_at: string | null;
  paused_at: string | null;
  paused_total_seconds: number;
  /** `null` means the duration is unknown and renders as an em dash (§7.8). */
  duration_seconds: number | null;
  gym_id: string | null;
  gym_other: string | null;
  split_day_id: string | null;
  /** Always filled: this is the display name for the workout's focus (§5). */
  focus_label: string;
  notes: string;
  /**
   * Planner P4.4: the plan this workout was started from, or null.
   * Optional only because rows written before the planner have no value.
   */
  plan_id?: string | null;
}

export interface WorkoutExercise extends BaseRow {
  workout_id: string;
  exercise_id: string;
  position: number;
  /** Non-null groups this exercise into a superset; members are consecutive. */
  superset_id: string | null;
  notes: string;
}

export interface WorkoutSet extends BaseRow {
  workout_exercise_id: string;
  position: number;
  set_type_id: string;
  weight: number;
  reps: number;
  duration_seconds: number | null;
  distance: number | null;
  speed: number | null;
  completed: boolean;
  completed_at: string | null;
  plate_config: PlateConfig | null;
  /**
   * Planner P4.4: the plan's rep range. Null on a set the athlete added.
   * Optional only because rows written before the planner have no value.
   */
  target_reps_min?: number | null;
  target_reps_max?: number | null;
}

export interface BodyWeight extends BaseRow {
  measured_at: string;
  weight: number;
}

/** AD-3: derived data. Local only, never synced. */
export interface PrRecord extends BaseRow {
  exercise_id: string;
  /** `'overall'` or a gym id (AD-11). */
  scope: string;
  weight: number;
  reps: number;
  /** The set that first achieved this record (PR-15). */
  set_id: string;
  achieved_at: string;
  last_matched_set_id: string;
  last_matched_at: string;
  is_weight_pr: boolean;
  retired_at: string | null;
  replaced_by_id: string | null;
}

export type OutboxOp = "put" | "delete";

/** Local only. Every local write appends here for the SyncEngine (AD-2). */
export interface OutboxEntry {
  id: string;
  table: string;
  row_id: string;
  op: OutboxOp;
  payload: string;
  queued_at: string;
}

/** Local only. Key/value: lastPulledAt, schemaVersion, storageMode, … (§5). */
export interface MetaEntry {
  key: string;
  value: string;
}

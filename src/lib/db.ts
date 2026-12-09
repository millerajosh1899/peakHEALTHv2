/**
 * AD-1: the UI always reads and writes Dexie. The home server is never queried
 * directly by components, which gives exactly one code path for offline mode,
 * local-only mode and cloud mode.
 *
 * This module owns the schema. Row types live in `./db-types`. Components must
 * not import this file — they go through a feature's `repo.ts` (AD-4).
 */
import Dexie, { type Table } from "dexie";
import type {
  BodyWeight,
  Equipment,
  Exercise,
  Gym,
  MetaEntry,
  MuscleGroup,
  OutboxEntry,
  Plate,
  PrRecord,
  Profile,
  SetType,
  Split,
  SplitDay,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "./db-types";

/**
 * The tables that carry the `BaseRow` envelope (and therefore the `deleted` flag).
 *
 * Shared by the import apply layer (which clears and bulk-writes them) and the v2
 * migration (which back-fills `deleted` from `deleted_at`). `pr_records`, `outbox`
 * and `meta` are not synced user data and are deliberately absent.
 */
/**
 * Meta keys from the pre-v3 cloud connection.
 *
 * Nothing reads them any more; the v4 upgrade names them here only so it can
 * delete them, which keeps the legacy spelling in exactly one place.
 */
const LEGACY_CLOUD_META_KEYS = ["supabaseUrl", "supabaseAnonKey", "lastPulledAt"];

export const SYNCED_TABLE_NAMES = [
  "profiles",
  "gyms",
  "equipment",
  "muscle_groups",
  "set_types",
  "plates",
  "exercises",
  "splits",
  "split_days",
  "workouts",
  "workout_exercises",
  "sets",
  "body_weights",
] as const;

export class PeakHealthDB extends Dexie {
  profiles!: Table<Profile, string>;
  gyms!: Table<Gym, string>;
  equipment!: Table<Equipment, string>;
  muscle_groups!: Table<MuscleGroup, string>;
  set_types!: Table<SetType, string>;
  plates!: Table<Plate, string>;
  exercises!: Table<Exercise, string>;
  splits!: Table<Split, string>;
  split_days!: Table<SplitDay, string>;
  workouts!: Table<Workout, string>;
  workout_exercises!: Table<WorkoutExercise, string>;
  sets!: Table<WorkoutSet, string>;
  body_weights!: Table<BodyWeight, string>;
  pr_records!: Table<PrRecord, string>;
  outbox!: Table<OutboxEntry, string>;
  meta!: Table<MetaEntry, string>;

  constructor() {
    super("peakhealth");
    // Versioned migrations live here (AD-2). Never edit a shipped version;
    // add a new `this.version(n).stores({...}).upgrade(...)` block instead.
    this.version(1).stores({
      profiles: "id, user_id, deleted_at",
      gyms: "id, user_id, name, deleted_at",
      equipment: "id, user_id, name, *gym_ids, deleted_at",
      muscle_groups: "id, user_id, name, deleted_at",
      set_types: "id, user_id, name, sort_order, deleted_at",
      plates: "id, user_id, weight, deleted_at",
      exercises:
        "id, user_id, name, type, equipment_id, *muscle_group_ids, deleted_at",
      splits: "id, user_id, name, is_active, deleted_at",
      split_days: "id, user_id, split_id, position, deleted_at",
      workouts:
        "id, user_id, status, started_at, gym_id, split_day_id, deleted_at",
      workout_exercises:
        "id, user_id, workout_id, exercise_id, position, deleted_at",
      sets: "id, user_id, workout_exercise_id, position, set_type_id, deleted_at",
      body_weights: "id, user_id, measured_at, deleted_at",
      pr_records: "id, exercise_id, scope, set_id, last_matched_set_id, retired_at",
      outbox: "id, table, row_id, queued_at",
      meta: "key",
    });

    /**
     * D-18: add an indexable `deleted` flag to every synced table.
     *
     * `deleted_at` is `null` for live rows, and IndexedDB cannot index `null`, so
     * "every live row" was a full predicate scan. `deleted` is `0` for live and `1`
     * for soft-deleted, kept in lock-step with `deleted_at`, and indexed.
     *
     * `stores()` must re-declare every table (an omitted store is dropped), and
     * `upgrade()` back-fills the flag from the existing `deleted_at`.
     */
    this.version(2)
      .stores({
        profiles: "id, user_id, deleted, deleted_at",
        gyms: "id, user_id, name, deleted, deleted_at",
        equipment: "id, user_id, name, *gym_ids, deleted, deleted_at",
        muscle_groups: "id, user_id, name, deleted, deleted_at",
        set_types: "id, user_id, name, sort_order, deleted, deleted_at",
        plates: "id, user_id, weight, deleted, deleted_at",
        exercises:
          "id, user_id, name, type, equipment_id, *muscle_group_ids, deleted, deleted_at",
        splits: "id, user_id, name, is_active, deleted, deleted_at",
        split_days: "id, user_id, split_id, position, deleted, deleted_at",
        workouts:
          "id, user_id, status, started_at, gym_id, split_day_id, deleted, deleted_at",
        workout_exercises:
          "id, user_id, workout_id, exercise_id, position, deleted, deleted_at",
        sets: "id, user_id, workout_exercise_id, position, set_type_id, deleted, deleted_at",
        body_weights: "id, user_id, measured_at, deleted, deleted_at",
        pr_records: "id, exercise_id, scope, set_id, last_matched_set_id, retired_at",
        outbox: "id, table, row_id, queued_at",
        meta: "key",
      })
      .upgrade(async (tx) => {
        for (const name of SYNCED_TABLE_NAMES) {
          await tx
            .table(name)
            .toCollection()
            .modify((row: { deleted_at: string | null; deleted: 0 | 1 }) => {
              row.deleted = (row.deleted_at === null ? 0 : 1) as 0 | 1;
            });
        }
      });

    /**
     * D-27: supersets — add `superset_id` to `workout_exercises` so the exercises
     * of a superset share one non-null id. Existing rows get `null` (standalone).
     */
    this.version(3)
      .stores({
        profiles: "id, user_id, deleted, deleted_at",
        gyms: "id, user_id, name, deleted, deleted_at",
        equipment: "id, user_id, name, *gym_ids, deleted, deleted_at",
        muscle_groups: "id, user_id, name, deleted, deleted_at",
        set_types: "id, user_id, name, sort_order, deleted, deleted_at",
        plates: "id, user_id, weight, deleted, deleted_at",
        exercises:
          "id, user_id, name, type, equipment_id, *muscle_group_ids, deleted, deleted_at",
        splits: "id, user_id, name, is_active, deleted, deleted_at",
        split_days: "id, user_id, split_id, position, deleted, deleted_at",
        workouts:
          "id, user_id, status, started_at, gym_id, split_day_id, deleted, deleted_at",
        workout_exercises:
          "id, user_id, workout_id, exercise_id, position, superset_id, deleted, deleted_at",
        sets: "id, user_id, workout_exercise_id, position, set_type_id, deleted, deleted_at",
        body_weights: "id, user_id, measured_at, deleted, deleted_at",
        pr_records: "id, exercise_id, scope, set_id, last_matched_set_id, retired_at",
        outbox: "id, table, row_id, queued_at",
        meta: "key",
      })
      .upgrade(async (tx) => {
        await tx
          .table("workout_exercises")
          .toCollection()
          .modify((row: { superset_id: string | null }) => {
            row.superset_id = null;
          });
      });

    /**
     * v4 (v3, Phase 2): the cloud connection moves to a self-hosted server.
     *
     * A device that was mirroring to the old cloud project drops back to
     * local-only and is told, once, to point the app at its server. No user row
     * and no outbox entry is touched — this migration deletes no data.
     *
     * Additive, as always: v1-v3 are shipped and are never edited.
     */
    this.version(4)
      .stores({
        profiles: "id, user_id, deleted, deleted_at",
        gyms: "id, user_id, name, deleted, deleted_at",
        equipment: "id, user_id, name, *gym_ids, deleted, deleted_at",
        muscle_groups: "id, user_id, name, deleted, deleted_at",
        set_types: "id, user_id, name, sort_order, deleted, deleted_at",
        plates: "id, user_id, weight, deleted, deleted_at",
        exercises:
          "id, user_id, name, type, equipment_id, *muscle_group_ids, deleted, deleted_at",
        splits: "id, user_id, name, is_active, deleted, deleted_at",
        split_days: "id, user_id, split_id, position, deleted, deleted_at",
        workouts:
          "id, user_id, status, started_at, gym_id, split_day_id, deleted, deleted_at",
        workout_exercises:
          "id, user_id, workout_id, exercise_id, position, superset_id, deleted, deleted_at",
        sets: "id, user_id, workout_exercise_id, position, set_type_id, deleted, deleted_at",
        body_weights: "id, user_id, measured_at, deleted, deleted_at",
        pr_records: "id, exercise_id, scope, set_id, last_matched_set_id, retired_at",
        outbox: "id, table, row_id, queued_at",
        meta: "key",
      })
      .upgrade(async (tx) => {
        const meta = tx.table("meta");
        const storedMode = (await meta.get("storageMode")) as
          | { key: string; value: string }
          | undefined;

        // Any non-local legacy value means the device was mirroring to the old
        // cloud project, so it falls back to local-only and asks for a server.
        // A device that never enabled sync is left alone (no banner).
        if (storedMode && storedMode.value !== "local") {
          await meta.put({ key: "storageMode", value: "local" });
          await meta.put({ key: "needsServerSetup", value: "1" });
        }

        // The address and key pointed at the old project, and the old pull
        // cursor was an ISO timestamp the cursor-based pull cannot use.
        for (const key of LEGACY_CLOUD_META_KEYS) {
          await meta.delete(key);
        }
      });

    /**
     * v5 (planner P4.4): planned sets and the plan a workout came from.
     *
     * Three nullable fields, so every existing row means "not from a plan".
     * Nothing is indexed: no query filters on them. The back-fill keeps the
     * local rows honest, because a stored row is read as a `Workout`/`WorkoutSet`
     * that carries the fields.
     */
    this.version(5)
      .stores({
        profiles: "id, user_id, deleted, deleted_at",
        gyms: "id, user_id, name, deleted, deleted_at",
        equipment: "id, user_id, name, *gym_ids, deleted, deleted_at",
        muscle_groups: "id, user_id, name, deleted, deleted_at",
        set_types: "id, user_id, name, sort_order, deleted, deleted_at",
        plates: "id, user_id, weight, deleted, deleted_at",
        exercises:
          "id, user_id, name, type, equipment_id, *muscle_group_ids, deleted, deleted_at",
        splits: "id, user_id, name, is_active, deleted, deleted_at",
        split_days: "id, user_id, split_id, position, deleted, deleted_at",
        workouts:
          "id, user_id, status, started_at, gym_id, split_day_id, deleted, deleted_at",
        workout_exercises:
          "id, user_id, workout_id, exercise_id, position, superset_id, deleted, deleted_at",
        sets: "id, user_id, workout_exercise_id, position, set_type_id, deleted, deleted_at",
        body_weights: "id, user_id, measured_at, deleted, deleted_at",
        pr_records: "id, exercise_id, scope, set_id, last_matched_set_id, retired_at",
        outbox: "id, table, row_id, queued_at",
        meta: "key",
      })
      .upgrade(async (tx) => {
        await tx
          .table("workouts")
          .toCollection()
          .modify((row: { plan_id?: string | null }) => {
            if (row.plan_id === undefined) row.plan_id = null;
          });
        await tx
          .table("sets")
          .toCollection()
          .modify((row: { target_reps_min?: number | null; target_reps_max?: number | null }) => {
            if (row.target_reps_min === undefined) row.target_reps_min = null;
            if (row.target_reps_max === undefined) row.target_reps_max = null;
          });
      });
  }
}

/** The single app-wide database handle. */
export const db = new PeakHealthDB();

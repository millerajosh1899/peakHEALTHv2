/**
 * AD-1: the UI always reads and writes Dexie. Supabase is never queried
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
  }
}

/** The single app-wide database handle. */
export const db = new PeakHealthDB();

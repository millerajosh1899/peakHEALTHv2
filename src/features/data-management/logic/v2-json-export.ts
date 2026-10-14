/**
 * v2 JSON export (§10.3). **Pure**.
 *
 * This is the canonical, lossless backup: every field of every table, verbatim.
 * PR records are deliberately **not** exported — they are derived from sets and
 * are rebuilt after import (PR-11), so shipping them would risk importing a stale
 * board over a correct one.
 *
 * Soft-deleted rows are omitted: they are invisible to the app, and exporting
 * tombstones would resurrect deleted data on a fresh install.
 */
import type {
  BodyWeight,
  Equipment,
  Exercise,
  Gym,
  MuscleGroup,
  Plate,
  Profile,
  SetType,
  Split,
  SplitDay,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";

export const V2_APP_ID = "peakhealth";
export const V2_SCHEMA_VERSION = 2;

/** Everything a backup contains. */
export interface V2ExportFile {
  app: typeof V2_APP_ID;
  schemaVersion: typeof V2_SCHEMA_VERSION;
  exportedAt: string;
  appVersion: string;
  profile: Profile | null;
  gyms: Gym[];
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  setTypes: SetType[];
  plates: Plate[];
  exercises: Exercise[];
  splits: Split[];
  splitDays: SplitDay[];
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
  bodyWeights: BodyWeight[];
}

/** The database contents an export is built from. */
export interface Snapshot {
  profile: Profile | null;
  gyms: Gym[];
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  setTypes: SetType[];
  plates: Plate[];
  exercises: Exercise[];
  splits: Split[];
  splitDays: SplitDay[];
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
  bodyWeights: BodyWeight[];
}

/** Drop soft-deleted rows (AD-2, I-3). */
function live<T extends { deleted_at: string | null }>(rows: T[]): T[] {
  return rows.filter((row) => row.deleted_at === null);
}

/** Build the export document. */
export function buildV2Json(
  snapshot: Snapshot,
  options: { exportedAt: string; appVersion: string },
): V2ExportFile {
  return {
    app: V2_APP_ID,
    schemaVersion: V2_SCHEMA_VERSION,
    exportedAt: options.exportedAt,
    appVersion: options.appVersion,
    profile: snapshot.profile && snapshot.profile.deleted_at === null ? snapshot.profile : null,
    gyms: live(snapshot.gyms),
    muscleGroups: live(snapshot.muscleGroups),
    equipment: live(snapshot.equipment),
    setTypes: live(snapshot.setTypes),
    plates: live(snapshot.plates),
    exercises: live(snapshot.exercises),
    splits: live(snapshot.splits),
    splitDays: live(snapshot.splitDays),
    workouts: live(snapshot.workouts),
    workoutExercises: live(snapshot.workoutExercises),
    sets: live(snapshot.sets),
    bodyWeights: live(snapshot.bodyWeights),
  };
}

/** Serialise with a stable key order and 2-space indent, so diffs are readable. */
export function serialiseV2Json(file: V2ExportFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** `peakhealth_backup_2026-10-13.json` — matches the v1 naming the user already has. */
export function v2JsonFilename(exportedAt: string): string {
  return `peakhealth_backup_${exportedAt.slice(0, 10)}.json`;
}

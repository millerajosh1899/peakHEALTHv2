/**
 * Exercise Library (§7.9).
 *
 * Delete is a **soft** delete (AD-2). An exercise that has history stays
 * resolvable so past workouts still render, and is displayed with an
 * "(archived)" suffix — see `displayExerciseName`.
 */
import type { Exercise, ExerciseType, PlateMode } from "@/lib/db-types";
import { db } from "@/lib/db";
import { getLive, listLive, putRow, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";
import { nameEquals, sortByName } from "@/lib/sort";

const TABLE = "exercises";

export interface ExerciseInput {
  name: string;
  type: ExerciseType;
  equipment_id: string | null;
  muscle_group_ids: string[];
  notes: string;
  plate_calc_enabled: boolean;
  bar_weight: number;
  plate_mode: PlateMode;
}

/** Live exercises, alphabetical (AD-11). */
export async function listExercises(): Promise<Exercise[]> {
  return sortByName(await listLive(db.exercises), (exercise) => exercise.name);
}

/**
 * Live **and** archived exercises.
 *
 * History and analytics resolve exercises by id, so an archived exercise must
 * still be findable or old workouts would render blank (§7.9).
 */
export async function listAllExercises(): Promise<Exercise[]> {
  const rows = await db.exercises.toArray();
  return sortByName(rows, (exercise) => exercise.name);
}

export const getExercise = (id: string): Promise<Exercise | undefined> =>
  getLive(db.exercises, id);

/** Archived exercises are still resolvable, just not selectable. */
export async function getExerciseIncludingArchived(
  id: string,
): Promise<Exercise | undefined> {
  return db.exercises.get(id);
}

/** §7.9: an archived exercise renders with an "(archived)" suffix. */
export function displayExerciseName(exercise: Pick<Exercise, "name" | "deleted_at">): string {
  return exercise.deleted_at === null ? exercise.name : `${exercise.name} (archived)`;
}

export async function createExercise(input: ExerciseInput): Promise<Exercise> {
  const name = input.name.trim();
  if (!name) throw new Error("Name is required");

  const existing = await listLive(db.exercises);
  if (existing.some((exercise) => nameEquals(exercise.name, name))) {
    throw new Error(`"${name}" already exists`);
  }

  return putRow(db.exercises, TABLE, { ...newRow(), ...input, name } as Exercise);
}

export async function updateExercise(
  id: string,
  input: ExerciseInput,
): Promise<Exercise | undefined> {
  const current = await getLive(db.exercises, id);
  if (!current) return undefined;
  const name = input.name.trim();
  if (!name) throw new Error("Name is required");

  const existing = await listLive(db.exercises);
  if (existing.some((other) => other.id !== id && nameEquals(other.name, name))) {
    throw new Error(`"${name}" already exists`);
  }

  return putRow(db.exercises, TABLE, { ...current, ...input, name });
}

/** §7.9: deletion is soft, so history keeps resolving. */
export async function deleteExercise(id: string): Promise<void> {
  await softDeleteRowById(db.exercises, TABLE, id);
}

/**
 * How many live workouts use this exercise. Drives the
 * "Used in N workouts — history is kept" warning (§7.9).
 */
export async function countWorkoutsUsingExercise(exerciseId: string): Promise<number> {
  const links = await db.workout_exercises
    .filter((row) => row.deleted_at === null && row.exercise_id === exerciseId)
    .toArray();

  const workoutIds = new Set(links.map((link) => link.workout_id));
  if (workoutIds.size === 0) return 0;

  const workouts = await db.workouts
    .filter((workout) => workout.deleted_at === null)
    .toArray();
  return workouts.filter((workout) => workoutIds.has(workout.id)).length;
}

/** Workout counts for every exercise at once, keyed by exercise id. */
export async function countWorkoutsPerExercise(): Promise<Record<string, number>> {
  const [links, workouts] = await Promise.all([
    db.workout_exercises.filter((row) => row.deleted_at === null).toArray(),
    db.workouts.filter((row) => row.deleted_at === null).toArray(),
  ]);

  const liveWorkoutIds = new Set(workouts.map((workout) => workout.id));
  const workoutIdsByExercise: Record<string, Set<string>> = {};
  for (const link of links) {
    if (!liveWorkoutIds.has(link.workout_id)) continue;
    (workoutIdsByExercise[link.exercise_id] ??= new Set()).add(link.workout_id);
  }

  const counts: Record<string, number> = {};
  for (const [exerciseId, ids] of Object.entries(workoutIdsByExercise)) {
    counts[exerciseId] = ids.size;
  }
  return counts;
}

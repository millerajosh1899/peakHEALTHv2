/**
 * Workout exercises and sets (§7.3, §7.7). AD-4: the only place that writes
 * `workout_exercises` and `sets`.
 */
import type { PlateConfig, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import { db } from "@/lib/db";
import { getLive, putRow, reorder, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";

const LINKS = "workout_exercises";
const SETS = "sets";

// ----------------------------------------------------------- workout exercises

/** The workout's exercises in order. */
export async function listWorkoutExercises(workoutId: string): Promise<WorkoutExercise[]> {
  const links = await db.workout_exercises
    .filter((row) => row.deleted_at === null && row.workout_id === workoutId)
    .toArray();
  return links.sort((a, b) => a.position - b.position);
}

export const getWorkoutExercise = (
  id: string,
): Promise<WorkoutExercise | undefined> => getLive(db.workout_exercises, id);

/** Append an exercise to the end of the workout. */
export async function addExerciseToWorkout(
  workoutId: string,
  exerciseId: string,
): Promise<WorkoutExercise> {
  const existing = await listWorkoutExercises(workoutId);
  const link = {
    ...newRow(),
    workout_id: workoutId,
    exercise_id: exerciseId,
    position: existing.length,
    notes: "",
  } as WorkoutExercise;

  return putRow(db.workout_exercises, LINKS, link);
}

/**
 * §7.3: removing an exercise also removes its sets.
 *
 * The confirmation for an exercise with completed sets is the caller's job — the
 * repo just performs the delete.
 */
export async function removeWorkoutExercise(workoutExerciseId: string): Promise<void> {
  const sets = await listSets(workoutExerciseId);

  await db.transaction("rw", db.workout_exercises, db.sets, db.outbox, db.meta, async () => {
    for (const set of sets) await softDeleteRowById(db.sets, SETS, set.id);
    await softDeleteRowById(db.workout_exercises, LINKS, workoutExerciseId);
  });
}

/** Persist a new exercise order, writing `position` from the array index. */
export async function reorderWorkoutExercises(
  ordered: WorkoutExercise[],
): Promise<void> {
  await reorder(db.workout_exercises, LINKS, ordered, (row, index) => ({
    ...row,
    position: index,
  }));
}

/** Update the workout-specific notes on an exercise (§7.3). */
export async function updateWorkoutExerciseNotes(
  id: string,
  notes: string,
): Promise<void> {
  const current = await getLive(db.workout_exercises, id);
  if (!current) return;
  await putRow(db.workout_exercises, LINKS, { ...current, notes });
}

// ---------------------------------------------------------------------- sets

/** The sets of one workout exercise, in order. */
export async function listSets(workoutExerciseId: string): Promise<WorkoutSet[]> {
  const sets = await db.sets
    .filter((row) => row.deleted_at === null && row.workout_exercise_id === workoutExerciseId)
    .toArray();
  return sets.sort((a, b) => a.position - b.position);
}

/** Every live set belonging to a workout, across all of its exercises. */
export async function listSetsForWorkout(workoutId: string): Promise<WorkoutSet[]> {
  const links = await listWorkoutExercises(workoutId);
  const linkIds = new Set(links.map((link) => link.id));
  if (linkIds.size === 0) return [];

  const sets = await db.sets
    .filter((row) => row.deleted_at === null && linkIds.has(row.workout_exercise_id))
    .toArray();
  return sets.sort((a, b) => a.position - b.position);
}

export const getSet = (id: string): Promise<WorkoutSet | undefined> => getLive(db.sets, id);

export interface NewSetInput {
  workoutExerciseId: string;
  setTypeId: string;
  weight: number;
  reps: number;
  durationSeconds?: number | null;
  distance?: number | null;
  speed?: number | null;
  plateConfig?: PlateConfig | null;
}

/** Append a set to a workout exercise. New sets start incomplete. */
export async function addSet(input: NewSetInput): Promise<WorkoutSet> {
  const existing = await listSets(input.workoutExerciseId);

  const set = {
    ...newRow(),
    workout_exercise_id: input.workoutExerciseId,
    position: existing.length,
    set_type_id: input.setTypeId,
    weight: input.weight,
    reps: input.reps,
    duration_seconds: input.durationSeconds ?? null,
    distance: input.distance ?? null,
    speed: input.speed ?? null,
    completed: false,
    completed_at: null,
    plate_config: input.plateConfig ?? null,
  } as WorkoutSet;

  return putRow(db.sets, SETS, set);
}

/**
 * Patch a set.
 *
 * §7.3: "If an exercise was complete and you add a set, it goes back to
 * incomplete" — that is naturally true here because a new set starts incomplete,
 * and `isExerciseComplete` requires every set to be complete.
 */
export async function updateSet(
  id: string,
  patch: Partial<Omit<WorkoutSet, "id" | "created_at" | "user_id" | "deleted_at">>,
): Promise<WorkoutSet | undefined> {
  const current = await getLive(db.sets, id);
  if (!current) return undefined;
  return putRow(db.sets, SETS, { ...current, ...patch });
}

/**
 * Mark a set complete or incomplete.
 *
 * `completed_at` is stamped on completion and cleared on un-completion, so the
 * history stays truthful.
 */
export async function setSetCompleted(
  id: string,
  completed: boolean,
): Promise<WorkoutSet | undefined> {
  return updateSet(id, {
    completed,
    completed_at: completed ? new Date().toISOString() : null,
  });
}

export async function deleteSet(id: string): Promise<void> {
  await softDeleteRowById(db.sets, SETS, id);
}

/** Persist a new set order within one exercise. */
export async function reorderSets(ordered: WorkoutSet[]): Promise<void> {
  await reorder(db.sets, SETS, ordered, (row, index) => ({ ...row, position: index }));
}

/**
 * Edits to a past workout (§7.7 edit mode).
 *
 * Every mutation here is followed by a PR rebuild for the exercises it touched,
 * because PR-11 lists "editing or deleting a set", "adding or editing a workout
 * with a past date", "changing a workout's gym or date", "changing a set's type"
 * and "toggling counts_for_prs" as rebuild triggers.
 */
import type { PlateConfig, Workout } from "@/lib/db-types";
import { db } from "@/lib/db";
import { putRow } from "@/lib/repo";
import { rebuildBoardsForExercise } from "@/features/prs";
import {
  addSet,
  deleteSet,
  getSet,
  removeWorkoutExercise,
  updateSet,
} from "@/features/workout";
import { defaultSetTypeId, resolvePrefill } from "@/features/workout/logic/prefill";
import { loadPrefillCandidates } from "@/features/workout/prefill-loader";

/** Patch workout-level fields and rebuild nothing (no PR-relevant change). */
export async function updateWorkoutFields(
  workout: Workout,
  patch: Partial<Pick<Workout, "title" | "focus_label" | "notes">>,
): Promise<void> {
  await putRow(db.workouts, "workouts", { ...workout, ...patch });
}

/**
 * Change the gym and/or the start time, then rebuild every exercise in the
 * workout: both fields change PR-9 ordering and gym scope membership.
 */
export async function updateWorkoutScope(
  workout: Workout,
  patch: Partial<Pick<Workout, "gym_id" | "gym_other" | "started_at" | "duration_seconds">>,
): Promise<void> {
  await putRow(db.workouts, "workouts", { ...workout, ...patch });

  const links = await db.workout_exercises
    .where("workout_id")
    .equals(workout.id)
    .and((row) => row.deleted === 0)
    .toArray();

  for (const exerciseId of new Set(links.map((link) => link.exercise_id))) {
    await rebuildBoardsForExercise(exerciseId);
  }
}

/**
 * Edit a single set, then rebuild its exercise's boards.
 *
 * PR-11: editing a set, or changing its type, changes PR eligibility.
 */
export async function editSetAndRebuild(
  setId: string,
  patch: Parameters<typeof updateSet>[1],
): Promise<void> {
  const updated = await updateSet(setId, patch);
  if (!updated) return;

  const link = await db.workout_exercises.get(updated.workout_exercise_id);
  if (link) await rebuildBoardsForExercise(link.exercise_id);
}

/**
 * Append a set to a past workout and rebuild.
 *
 * Prefill follows AD-11: the new set copies the previous set in this exercise,
 * and otherwise takes its weight and plate config from the most recent earlier
 * completed session of the same type.
 */
export async function addSetAndRebuild({
  workoutId,
  workoutExerciseId,
  exerciseId,
  gymId,
  previousSet,
  firstSetTypeId,
}: {
  workoutId: string;
  workoutExerciseId: string;
  exerciseId: string;
  gymId: string | null;
  previousSet?: { set_type_id: string; weight: number; reps: number; plate_config: PlateConfig | null };
  firstSetTypeId: string;
}): Promise<void> {
  const setTypeId = defaultSetTypeId(
    previousSet ? { setTypeId: previousSet.set_type_id } : undefined,
    firstSetTypeId,
  );

  const candidates = await loadPrefillCandidates(exerciseId, { excludeWorkoutId: workoutId });
  const prefill = resolvePrefill({
    candidates,
    setTypeId,
    currentGymId: gymId,
    previousSetInExercise: previousSet
      ? {
          weight: previousSet.weight,
          reps: previousSet.reps,
          plateConfig: previousSet.plate_config,
        }
      : undefined,
  });

  await addSet({
    workoutExerciseId,
    setTypeId,
    weight: prefill.weight === "" ? 0 : prefill.weight,
    reps: prefill.reps === "" ? 0 : prefill.reps,
    plateConfig: prefill.plateConfig,
  });

  await rebuildBoardsForExercise(exerciseId);
}

/** Delete a set and rebuild its exercise's boards (PR-11). */
export async function deleteSetAndRebuild(setId: string): Promise<void> {
  const set = await getSet(setId);
  if (!set) return;

  const link = await db.workout_exercises.get(set.workout_exercise_id);
  await deleteSet(setId);
  if (link) await rebuildBoardsForExercise(link.exercise_id);
}

/** Remove an exercise (and its sets) from a past workout, then rebuild (PR-11). */
export async function removeExerciseAndRebuild(
  workoutExerciseId: string,
  exerciseId: string,
): Promise<void> {
  await removeWorkoutExercise(workoutExerciseId);
  await rebuildBoardsForExercise(exerciseId);
}

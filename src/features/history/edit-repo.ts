/**
 * Edits to a past workout (§7.7 edit mode).
 *
 * Every mutation here is followed by a PR rebuild for the exercises it touched,
 * because PR-11 lists "editing or deleting a set", "adding or editing a workout
 * with a past date", "changing a workout's gym or date", "changing a set's type"
 * and "toggling counts_for_prs" as rebuild triggers.
 */
import type { Workout } from "@/lib/db-types";
import { db } from "@/lib/db";
import { putRow } from "@/lib/repo";
import { rebuildBoardsForExercise } from "@/features/prs";
import { updateSet } from "@/features/workout";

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
    .filter((row) => row.deleted_at === null && row.workout_id === workout.id)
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

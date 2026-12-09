/**
 * Planner P4.3: the exercises a swap can choose from.
 *
 * The brief asks for "exercises with the same movement pattern". Movement
 * patterns are resolved on Josh's server, so the app has no tag of its own; the
 * closest signal in the local data is the shared muscle group. Candidates with a
 * shared muscle group come first, most recently used before the rest.
 */
import type { Workout } from "@/lib/db-types";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { compareAlphabetical } from "@/lib/sort";

export interface SwapCandidate {
  id: string;
  name: string;
  /** Shares at least one muscle group with the exercise being replaced. */
  sameMuscle: boolean;
  /** The last completed workout this exercise appeared in. */
  lastUsedAt: string | null;
}

/**
 * Every live exercise, ordered for the swap picker.
 *
 * One scan of the workouts and one of the links, so opening the sheet does not
 * run a query per exercise.
 */
export async function loadSwapCandidates(
  currentExerciseId: string,
): Promise<SwapCandidate[]> {
  const [exercises, workouts, links] = await Promise.all([
    listLive(db.exercises),
    listLive(db.workouts),
    listLive(db.workout_exercises),
  ]);

  const completedAt = new Map<string, string>();
  for (const workout of workouts as Workout[]) {
    if (workout.status === "completed") completedAt.set(workout.id, workout.started_at);
  }

  const lastUsed = new Map<string, string>();
  for (const link of links) {
    const startedAt = completedAt.get(link.workout_id);
    if (!startedAt) continue;
    const previous = lastUsed.get(link.exercise_id);
    if (!previous || startedAt > previous) lastUsed.set(link.exercise_id, startedAt);
  }

  const current = exercises.find((exercise) => exercise.id === currentExerciseId);
  const currentMuscles = new Set(current?.muscle_group_ids ?? []);

  return exercises
    .map((exercise) => ({
      id: exercise.id,
      name: exercise.name,
      sameMuscle:
        currentMuscles.size > 0 &&
        exercise.muscle_group_ids.some((id) => currentMuscles.has(id)),
      lastUsedAt: lastUsed.get(exercise.id) ?? null,
    }))
    .sort((a, b) => {
      if (a.sameMuscle !== b.sameMuscle) return a.sameMuscle ? -1 : 1;
      if (a.lastUsedAt !== b.lastUsedAt) {
        if (a.lastUsedAt === null) return 1;
        if (b.lastUsedAt === null) return -1;
        return a.lastUsedAt < b.lastUsedAt ? 1 : -1;
      }
      return compareAlphabetical(a.name, b.name);
    });
}

/** The exercises the avoid list can offer, alphabetically. */
export async function listPlannerExercises(): Promise<Array<{ id: string; name: string }>> {
  const exercises = await listLive(db.exercises);
  return exercises
    .map((exercise) => ({ id: exercise.id, name: exercise.name }))
    .sort((a, b) => compareAlphabetical(a.name, b.name));
}

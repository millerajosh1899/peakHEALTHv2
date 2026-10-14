/**
 * Loads the prior sets that AD-11's prefill rule ranks, for one exercise.
 *
 * Kept separate from `repo.ts` so each file stays small and the prefill query
 * (which touches four tables) is easy to find.
 */
import type { PlateConfig } from "@/lib/db-types";
import { db } from "@/lib/db";

/** A set-shaped value the pure prefill logic can consume. */
export interface PrefillCandidate {
  setTypeId: string;
  weight: number;
  reps: number;
  plateConfig: PlateConfig | null;
  gymId: string | null;
  workoutStartedAt: string;
  workoutExercisePosition: number;
  setPosition: number;
}

/**
 * Gather prior sets for one exercise.
 *
 * Only **completed** workouts count, because AD-11 says "the most recent previous
 * completed workout with E".
 */
export async function loadPrefillCandidates(
  exerciseId: string,
  options: { excludeWorkoutId?: string } = {},
): Promise<PrefillCandidate[]> {
  // Index seeks (D-18): `deleted` on workouts, `exercise_id` on links.
  const [workouts, links] = await Promise.all([
    db.workouts
      .where("deleted")
      .equals(0)
      .and((row) => row.status === "completed")
      .toArray(),
    db.workout_exercises
      .where("exercise_id")
      .equals(exerciseId)
      .and((row) => row.deleted === 0)
      .toArray(),
  ]);

  const workoutById = new Map(workouts.map((workout) => [workout.id, workout]));
  const relevantLinks = links.filter((link) => {
    if (options.excludeWorkoutId && link.workout_id === options.excludeWorkoutId) return false;
    return workoutById.has(link.workout_id);
  });

  if (relevantLinks.length === 0) return [];

  const linkById = new Map(relevantLinks.map((link) => [link.id, link]));
  // Seek the `deleted` index, then match links in memory (an `anyOf` per link
  // id is slower in fake-indexeddb, which the unit tests run against).
  const sets = await db.sets
    .where("deleted")
    .equals(0)
    .and((row) => linkById.has(row.workout_exercise_id))
    .toArray();

  return sets.map((set) => {
    const link = linkById.get(set.workout_exercise_id) as (typeof relevantLinks)[number];
    const workout = workoutById.get(link.workout_id) as (typeof workouts)[number];
    return {
      setTypeId: set.set_type_id,
      weight: set.weight,
      reps: set.reps,
      plateConfig: set.plate_config,
      gymId: workout.gym_id,
      workoutStartedAt: workout.started_at,
      workoutExercisePosition: link.position,
      setPosition: set.position,
    };
  });
}

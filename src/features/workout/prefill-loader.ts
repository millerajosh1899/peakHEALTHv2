/**
 * Loads the prior sets that AD-11's prefill rule ranks, for one exercise.
 *
 * Kept separate from `repo.ts` so each file stays small and the prefill query
 * (which touches four tables) is easy to find.
 */
import type { PlateConfig, Workout } from "@/lib/db-types";
import { db } from "@/lib/db";
import { listLiveForKeys } from "@/lib/repo";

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
  // This exercise's prior links (index seek), then only the workouts those links
  // belong to (bulkGet), then only their sets (per-link index seeks). None of
  // these read the whole `sets` table — a full scan was ~218 ms at 4,500 sets
  // (4× CPU) and ran on every "add exercise"/"add set" tap.
  const links = await db.workout_exercises
    .where("exercise_id")
    .equals(exerciseId)
    .and((row) => row.deleted === 0)
    .toArray();

  const workoutIds = [...new Set(links.map((link) => link.workout_id))];
  const workoutRows = workoutIds.length > 0 ? await db.workouts.bulkGet(workoutIds) : [];
  const workoutById = new Map<string, Workout>();
  for (const workout of workoutRows) {
    if (workout && workout.deleted === 0 && workout.status === "completed") {
      workoutById.set(workout.id, workout);
    }
  }

  const relevantLinks = links.filter((link) => {
    if (options.excludeWorkoutId && link.workout_id === options.excludeWorkoutId) return false;
    return workoutById.has(link.workout_id);
  });

  if (relevantLinks.length === 0) return [];

  const linkById = new Map(relevantLinks.map((link) => [link.id, link]));
  const sets = await listLiveForKeys(
    db.sets,
    "workout_exercise_id",
    relevantLinks.map((link) => link.id),
  );

  return sets.map((set) => {
    const link = linkById.get(set.workout_exercise_id) as (typeof relevantLinks)[number];
    const workout = workoutById.get(link.workout_id) as Workout;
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

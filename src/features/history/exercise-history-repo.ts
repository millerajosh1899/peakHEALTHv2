/**
 * One exercise's past sessions (§7.3 exercise history).
 *
 * Reads the **completed** workouts that contain the exercise and, for each, the
 * sets logged for it. Split from `repo.ts` (the history list) so each file stays
 * small.
 */
import type { PrRecord, Workout, WorkoutSet } from "@/lib/db-types";
import { db } from "@/lib/db";

export interface ExerciseHistorySession {
  workoutId: string;
  /** `workouts.started_at`, ISO UTC. */
  startedAt: string;
  /** The gym's name, the free-text "other" gym, or null when none was recorded. */
  gymName: string | null;
  /** Always set: the workout's display focus (§5). */
  focusLabel: string;
  sets: WorkoutSet[];
  /** PR records keyed by the set that created them (PR-12). */
  recordsBySetId: Map<string, PrRecord[]>;
}

/**
 * Completed sessions containing this exercise, newest first.
 *
 * An exercise logged twice in one workout is reported as **one** session, with its
 * sets in the order they were logged, so the list never repeats a date.
 */
export async function listExerciseHistory(
  exerciseId: string,
): Promise<ExerciseHistorySession[]> {
  const [workouts, links, gyms, records] = await Promise.all([
    db.workouts
      .where("deleted").equals(0)
      .filter((row) => row.status === "completed")
      .toArray(),
    db.workout_exercises
      .where("deleted").equals(0)
      .filter((row) => row.exercise_id === exerciseId)
      .toArray(),
    db.gyms.where("deleted").equals(0).toArray(),
    db.pr_records.toArray(),
  ]);

  const workoutById = new Map(workouts.map((workout) => [workout.id, workout]));
  const relevantLinks = links.filter((link) => workoutById.has(link.workout_id));
  if (relevantLinks.length === 0) return [];

  const linkIds = new Set(relevantLinks.map((link) => link.id));
  const sets = (await db.sets.where("deleted").equals(0).toArray()).filter((set) =>
    linkIds.has(set.workout_exercise_id),
  );

  const setIds = new Set(sets.map((set) => set.id));
  const recordsBySetId = new Map<string, PrRecord[]>();
  for (const record of records) {
    if (!setIds.has(record.set_id)) continue;
    const list = recordsBySetId.get(record.set_id) ?? [];
    list.push(record);
    recordsBySetId.set(record.set_id, list);
  }

  const setsByLink = new Map<string, WorkoutSet[]>();
  for (const set of sets) {
    const list = setsByLink.get(set.workout_exercise_id) ?? [];
    list.push(set);
    setsByLink.set(set.workout_exercise_id, list);
  }

  const linksByWorkout = new Map<string, typeof relevantLinks>();
  for (const link of relevantLinks) {
    const list = linksByWorkout.get(link.workout_id) ?? [];
    list.push(link);
    linksByWorkout.set(link.workout_id, list);
  }

  const gymById = new Map(gyms.map((gym) => [gym.id, gym]));

  return [...linksByWorkout.entries()]
    .map(([workoutId, workoutLinks]) => {
      const workout = workoutById.get(workoutId) as Workout;
      const ordered = [...workoutLinks].sort((a, b) => a.position - b.position);
      return {
        workoutId,
        startedAt: workout.started_at,
        gymName: workout.gym_id
          ? (gymById.get(workout.gym_id)?.name ?? null)
          : workout.gym_other,
        focusLabel: workout.focus_label,
        sets: ordered.flatMap((link) =>
          (setsByLink.get(link.id) ?? []).sort((a, b) => a.position - b.position),
        ),
        recordsBySetId,
      };
    })
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}

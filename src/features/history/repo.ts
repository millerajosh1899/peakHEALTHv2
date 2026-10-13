/**
 * History list data access (§7.7). AD-4: the only place that reads history rows.
 *
 * Everything the list and the filter sheet need is assembled here, so the pages
 * stay presentational and all the arithmetic comes from pure functions.
 */
import type { Workout, WorkoutSet } from "@/lib/db-types";
import { db } from "@/lib/db";
import type { FilterableWorkout } from "./logic/filters";
import { summarizeWorkout, type WorkoutSummary } from "./logic/summarize";

export interface HistoryEntry {
  workout: Workout;
  summary: WorkoutSummary;
  gymName: string | null;
  /** The flattened shape the pure filters operate on. */
  filterable: FilterableWorkout;
}

/** Load every completed workout with its summary, newest first. */
export async function listHistoryEntries(): Promise<HistoryEntry[]> {
  const [workouts, links, sets, exercises, muscleGroups, gyms, records] = await Promise.all([
    db.workouts
      .filter((row) => row.deleted_at === null && row.status === "completed")
      .toArray(),
    db.workout_exercises.filter((row) => row.deleted_at === null).toArray(),
    db.sets.filter((row) => row.deleted_at === null).toArray(),
    db.exercises.toArray(),
    db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    db.gyms.filter((row) => row.deleted_at === null).toArray(),
    db.pr_records.toArray(),
  ]);

  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const gymById = new Map(gyms.map((gym) => [gym.id, gym]));
  const knownMuscleGroupIds = new Set(muscleGroups.map((group) => group.id));
  const prSetIds = new Set(records.map((record) => record.set_id));

  const linksByWorkout = new Map<string, typeof links>();
  for (const link of links) {
    const list = linksByWorkout.get(link.workout_id) ?? [];
    list.push(link);
    linksByWorkout.set(link.workout_id, list);
  }

  const setsByLink = new Map<string, WorkoutSet[]>();
  for (const set of sets) {
    const list = setsByLink.get(set.workout_exercise_id) ?? [];
    list.push(set);
    setsByLink.set(set.workout_exercise_id, list);
  }

  const entries: HistoryEntry[] = workouts.map((workout) => {
    const workoutLinks = (linksByWorkout.get(workout.id) ?? []).sort(
      (a, b) => a.position - b.position,
    );

    const setEntries = workoutLinks.flatMap((link) =>
      (setsByLink.get(link.id) ?? []).map((set) => ({ set, exerciseId: link.exercise_id })),
    );

    const muscleGroupIdsByExercise = new Map<string, string[]>();
    for (const link of workoutLinks) {
      muscleGroupIdsByExercise.set(
        link.exercise_id,
        (exerciseById.get(link.exercise_id)?.muscle_group_ids ?? []).filter((id) =>
          knownMuscleGroupIds.has(id),
        ),
      );
    }

    const prCount = setEntries.filter((entry) => prSetIds.has(entry.set.id)).length;

    return {
      workout,
      gymName: workout.gym_id
        ? (gymById.get(workout.gym_id)?.name ?? null)
        : workout.gym_other,
      summary: summarizeWorkout({
        sets: setEntries,
        exerciseCount: workoutLinks.length,
        prCount,
        muscleGroupIdsByExercise,
      }),
      filterable: {
        id: workout.id,
        started_at: workout.started_at,
        gym_id: workout.gym_id,
        split_day_id: workout.split_day_id,
        exerciseIds: [...new Set(workoutLinks.map((link) => link.exercise_id))],
        muscleGroupIds: [
          ...new Set(
            workoutLinks.flatMap(
              (link) => exerciseById.get(link.exercise_id)?.muscle_group_ids ?? [],
            ),
          ),
        ],
        prCount,
      },
    };
  });

  // §7.7: reverse chronological.
  return entries.sort((a, b) => (a.workout.started_at < b.workout.started_at ? 1 : -1));
}

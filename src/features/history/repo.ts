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

export interface HistoryListOptions {
  /**
   * Only build summaries for the newest N workouts.
   *
   * The dashboard shows three cards, so summarising the other 179 is wasted work.
   * This does **not** narrow the table reads — see the note in `listHistoryEntries`.
   */
  limit?: number;
}

/** Load completed workouts with their summaries, newest first. */
export async function listHistoryEntries(
  options: HistoryListOptions = {},
): Promise<HistoryEntry[]> {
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

  /**
   * Why this still reads every set, even when `limit` is 3.
   *
   * Narrowing with `db.sets.where("workout_exercise_id").anyOf(linkIds)` looks
   * like the obvious win, and in a browser it probably is — a real IndexedDB
   * resolves `anyOf` as a union of index cursors. But measured under
   * `fake-indexeddb`, which implements `anyOf` as a separate index walk per key,
   * it took **887 ms for ~30 keys against 276 ms for the full table scan**. Rather
   * than ship a change that is 3× slower in the only environment we can measure,
   * the scan stays and `limit` only skips the summary work.
   *
   * `deleted_at` cannot be indexed (IndexedDB will not index `null`), so a full
   * predicate scan is the shape this schema gives us. The durable fix is an
   * indexed non-null marker column, which is a schema version bump for a later
   * phase.
   */
  const ordered = workouts.sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
  const selected = options.limit === undefined ? ordered : ordered.slice(0, options.limit);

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

  const entries: HistoryEntry[] = selected.map((workout) => {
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

  // Already reverse chronological: `selected` was ordered before the child reads.
  return entries;
}

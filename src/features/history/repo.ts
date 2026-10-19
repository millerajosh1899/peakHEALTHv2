/**
 * History list data access (§7.7). AD-4: the only place that reads history rows.
 *
 * Everything the list and the filter sheet need is assembled here, so the pages
 * stay presentational and all the arithmetic comes from pure functions.
 */
import type {
  Exercise,
  Gym,
  MuscleGroup,
  PrRecord,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import { db } from "@/lib/db";
import { listLive, listLiveForKeys } from "@/lib/repo";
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
  const completed = await db.workouts
    .where("deleted").equals(0)
    .filter((row) => row.status === "completed")
    .toArray();
  const ordered = completed.sort((a, b) => (a.started_at < b.started_at ? 1 : -1));

  if (options.limit === undefined) {
    // Full history: one pass over the live links/sets tables. Per-workout index
    // seeks carry per-cursor overhead, so for "everything" a single scan is the
    // right shape — see assembleEntries below.
    return assembleEntries(
      ordered,
      await listLive(db.workout_exercises),
      await listLive(db.sets),
      await db.exercises.toArray(),
      await listLive(db.muscle_groups),
      await listLive(db.gyms),
      await db.pr_records.toArray(),
    );
  }

  // Recent window (dashboard): read only the rows for the newest N workouts.
  // The `sets` table is the expensive one — a full scan is ~218 ms at 4,500 sets
  // (4× CPU) where per-key seeks are ~2 ms, so never scan the whole table for a
  // 3-card preview.
  const selected = ordered.slice(0, options.limit);
  if (selected.length === 0) return [];

  const [links, exercises, muscleGroups, gyms, records] = await Promise.all([
    listLiveForKeys(db.workout_exercises, "workout_id", selected.map((w) => w.id)),
    db.exercises.toArray(),
    listLive(db.muscle_groups),
    listLive(db.gyms),
    db.pr_records.toArray(),
  ]);
  const sets = await listLiveForKeys(
    db.sets,
    "workout_exercise_id",
    links.map((link) => link.id),
  );

  return assembleEntries(selected, links, sets, exercises, muscleGroups, gyms, records);
}

/** Join a set of workouts with their children and build summaries. Pure over inputs. */
function assembleEntries(
  selected: Workout[],
  links: WorkoutExercise[],
  sets: WorkoutSet[],
  exercises: Exercise[],
  muscleGroups: MuscleGroup[],
  gyms: Gym[],
  records: PrRecord[],
): HistoryEntry[] {
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const gymById = new Map(gyms.map((gym) => [gym.id, gym]));
  const knownMuscleGroupIds = new Set(muscleGroups.map((group) => group.id));
  const prSetIds = new Set(records.map((record) => record.set_id));

  const linksByWorkout = new Map<string, WorkoutExercise[]>();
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

  return selected.map((workout) => {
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
}

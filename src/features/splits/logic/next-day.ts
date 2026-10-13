/**
 * §8.4 — Next workout in the split. Pure: no React, no database.
 *
 * "Take the active split's days ordered by `position`. Find the most recent
 *  completed workout whose `split_day_id` belongs to this split. Next = the day
 *  at `(index + 1) % n`. If there isn't one, use the first day."
 */
import type { SplitDay } from "@/lib/db-types";

export interface CompletedWorkoutRef {
  split_day_id: string | null;
  started_at: string;
}

/**
 * Index into `orderedDays` of the next day to train.
 *
 * Returns 0 when there is no usable history, and -1 only when the split has no
 * days at all.
 */
export function computeNextDayIndex(
  orderedDays: SplitDay[],
  completedWorkouts: CompletedWorkoutRef[],
): number {
  if (orderedDays.length === 0) return -1;

  const dayIds = new Set(orderedDays.map((day) => day.id));
  const relevant = completedWorkouts.filter(
    (workout) => workout.split_day_id !== null && dayIds.has(workout.split_day_id),
  );

  if (relevant.length === 0) return 0;

  // Most recent by start time. Ties resolve to the later element, which is fine
  // because two workouts cannot legitimately share a start timestamp.
  const latest = relevant.reduce((newest, workout) =>
    workout.started_at > newest.started_at ? workout : newest,
  );

  const index = orderedDays.findIndex((day) => day.id === latest.split_day_id);
  if (index === -1) return 0;
  return (index + 1) % orderedDays.length;
}

/** The next day to train, or undefined when the split has no days. */
export function computeNextSplitDay(
  orderedDays: SplitDay[],
  completedWorkouts: CompletedWorkoutRef[],
): SplitDay | undefined {
  const index = computeNextDayIndex(orderedDays, completedWorkouts);
  return index === -1 ? undefined : orderedDays[index];
}

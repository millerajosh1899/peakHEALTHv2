/**
 * History filters (§7.7). **Pure**: no React, no database.
 *
 * "Filters (a sheet with active-filter chips): date range, gym, focus/split day,
 *  exercise, muscle group, 'has PR'."
 *
 * All supplied filters combine with **AND**, so adding a filter can only ever
 * narrow the result set.
 */
import { localDayKey } from "@/lib/dates";

export interface HistoryFilters {
  /** Inclusive local day, `yyyy-MM-dd`. */
  from: string | null;
  /** Inclusive local day, `yyyy-MM-dd`. */
  to: string | null;
  gymId: string | null;
  splitDayId: string | null;
  exerciseId: string | null;
  muscleGroupId: string | null;
  hasPr: boolean;
}

export const EMPTY_FILTERS: HistoryFilters = {
  from: null,
  to: null,
  gymId: null,
  splitDayId: null,
  exerciseId: null,
  muscleGroupId: null,
  hasPr: false,
};

/**
 * The flattened shape the filters operate on.
 *
 * Denormalizing the exercise and muscle-group ids onto the workout keeps the
 * predicate a plain function, which is what makes it testable without a database.
 */
export interface FilterableWorkout {
  id: string;
  /** ISO UTC, as stored. */
  started_at: string;
  gym_id: string | null;
  split_day_id: string | null;
  /** Exercise ids in this workout. */
  exerciseIds: string[];
  /** Muscle group ids across those exercises. */
  muscleGroupIds: string[];
  /** How many PR records this workout's sets created. */
  prCount: number;
}

/** Apply every active filter, AND-combined. Order of the input is preserved. */
export function applyHistoryFilters<T extends FilterableWorkout>(
  workouts: T[],
  filters: HistoryFilters,
): T[] {
  return workouts.filter((workout) => {
    // AD-8: the date range is a *local calendar* range, not a UTC instant range.
    const day = localDayKey(workout.started_at);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;

    if (filters.gymId && workout.gym_id !== filters.gymId) return false;
    if (filters.splitDayId && workout.split_day_id !== filters.splitDayId) return false;

    if (filters.exerciseId && !workout.exerciseIds.includes(filters.exerciseId)) {
      return false;
    }
    if (
      filters.muscleGroupId &&
      !workout.muscleGroupIds.includes(filters.muscleGroupId)
    ) {
      return false;
    }
    if (filters.hasPr && workout.prCount === 0) return false;

    return true;
  });
}

/** How many filters are active. Drives the filter button's badge. */
export function countActiveFilters(filters: HistoryFilters): number {
  let count = 0;
  if (filters.from) count += 1;
  if (filters.to) count += 1;
  if (filters.gymId) count += 1;
  if (filters.splitDayId) count += 1;
  if (filters.exerciseId) count += 1;
  if (filters.muscleGroupId) count += 1;
  if (filters.hasPr) count += 1;
  return count;
}

export function hasActiveFilters(filters: HistoryFilters): boolean {
  return countActiveFilters(filters) > 0;
}

/** Clear one filter by key, for the removable active-filter chips. */
export function clearFilter(
  filters: HistoryFilters,
  key: keyof HistoryFilters,
): HistoryFilters {
  return { ...filters, [key]: key === "hasPr" ? false : null };
}

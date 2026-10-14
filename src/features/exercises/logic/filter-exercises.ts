/**
 * §7.5 Exercise Picker filtering.
 *
 * Pure: takes the live exercises and the filter criteria and returns the rows to
 * show. Extracted from the picker component so the pre-filter rules the workout
 * relies on — focus (split-day muscle groups) and gym (available equipment) — are
 * unit-tested independently of React.
 */
import type { Exercise, ExerciseType } from "@/lib/db-types";
import { compareAlphabetical } from "@/lib/sort";

/** `"all"` keeps every type; otherwise only that type is shown. */
export type ExerciseTypeFilter = "all" | ExerciseType;

export interface ExerciseFilterCriteria {
  type: ExerciseTypeFilter;
  /** Empty means no muscle-group filter; otherwise an OR across the selection. */
  muscleGroupIds: string[];
  /** Empty means no equipment filter; otherwise the exercise's equipment must match. */
  equipmentIds: string[];
  /** Case-insensitive substring match on the exercise name. */
  query: string;
}

/**
 * An exercise is visible when it matches every active filter. Empty
 * muscle-group/equipment selections disable that filter entirely (they do not
 * mean "no muscle group" / "no equipment"). Results are alphabetical (AD-11).
 */
export function filterExercises(
  exercises: readonly Exercise[],
  criteria: ExerciseFilterCriteria,
): Exercise[] {
  const needle = criteria.query.trim().toLowerCase();

  return exercises
    .filter((exercise) => criteria.type === "all" || exercise.type === criteria.type)
    .filter(
      (exercise) =>
        criteria.muscleGroupIds.length === 0 ||
        exercise.muscle_group_ids.some((id) => criteria.muscleGroupIds.includes(id)),
    )
    .filter(
      (exercise) =>
        criteria.equipmentIds.length === 0 ||
        (exercise.equipment_id !== null &&
          criteria.equipmentIds.includes(exercise.equipment_id)),
    )
    .filter((exercise) => (needle ? exercise.name.toLowerCase().includes(needle) : true))
    .sort((a, b) => compareAlphabetical(a.name, b.name));
}

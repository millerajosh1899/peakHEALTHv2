"use client";

import { useState } from "react";
import type { Exercise } from "@/lib/db-types";
import { filterExercises, type ExerciseTypeFilter } from "./logic/filter-exercises";

/** Sentinel meaning "no filter" for the single-select muscle/equipment filters. */
export const NO_FILTER = "all";
/** Muscle-only sentinel meaning "all focus muscle groups" (the split day's groups). */
export const FOCUS_FILTER = "focus";

export interface ExerciseFilters {
  typeFilter: ExerciseTypeFilter;
  setTypeFilter: (next: ExerciseTypeFilter) => void;
  /** `"focus"` (all focus groups), `"all"` (no filter), or a muscle group id. */
  muscleFilter: string;
  setMuscleFilter: (next: string) => void;
  /** `"all"` (no filter) or an equipment id. */
  equipmentFilter: string;
  setEquipmentFilter: (next: string) => void;
  query: string;
  setQuery: (next: string) => void;
  /** Reset every filter to the §7.5 defaults. */
  reset: () => void;
  /** Apply all four filters to a list of exercises (alphabetical, AD-11). */
  apply: (exercises: readonly Exercise[]) => Exercise[];
}

/**
 * §7.5 picker filters — shared by the single-tap Exercise Picker and the superset
 * picker. Muscle group and equipment are single-select, but the muscle filter
 * defaults to `"focus"` (all of the split day's muscle groups) when there is one.
 */
export function useExerciseFilters(focusMuscleGroupIds: string[]): ExerciseFilters {
  const defaultMuscle = focusMuscleGroupIds.length > 0 ? FOCUS_FILTER : NO_FILTER;
  const [typeFilter, setTypeFilter] = useState<ExerciseTypeFilter>("all");
  const [muscleFilter, setMuscleFilter] = useState<string>(defaultMuscle);
  const [equipmentFilter, setEquipmentFilter] = useState<string>(NO_FILTER);
  const [query, setQuery] = useState("");

  const reset = () => {
    setTypeFilter("all");
    setMuscleFilter(defaultMuscle);
    setEquipmentFilter(NO_FILTER);
    setQuery("");
  };

  const apply = (exercises: readonly Exercise[]): Exercise[] =>
    filterExercises(exercises, {
      type: typeFilter,
      muscleGroupIds:
        muscleFilter === FOCUS_FILTER
          ? focusMuscleGroupIds
          : muscleFilter === NO_FILTER
            ? []
            : [muscleFilter],
      equipmentId: equipmentFilter === NO_FILTER ? null : equipmentFilter,
      query,
    });

  return {
    typeFilter,
    setTypeFilter,
    muscleFilter,
    setMuscleFilter,
    equipmentFilter,
    setEquipmentFilter,
    query,
    setQuery,
    reset,
    apply,
  };
}

"use client";

import { useState } from "react";
import type { Exercise } from "@/lib/db-types";
import { filterExercises, type ExerciseTypeFilter } from "./logic/filter-exercises";

/** Sentinel value for the single-select muscle/equipment filters. */
const NO_FILTER = "all";

export interface ExerciseFilters {
  typeFilter: ExerciseTypeFilter;
  setTypeFilter: (next: ExerciseTypeFilter) => void;
  /** Selected muscle group id, or `"all"` for no muscle-group filter. */
  muscleFilter: string;
  setMuscleFilter: (next: string) => void;
  /** Selected equipment id, or `"all"` for no equipment filter. */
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
 * picker. Muscle group and equipment are single-select: picking one replaces the
 * previous choice (the `"all"` sentinel means no filter).
 */
export function useExerciseFilters(): ExerciseFilters {
  const [typeFilter, setTypeFilter] = useState<ExerciseTypeFilter>("all");
  const [muscleFilter, setMuscleFilter] = useState<string>(NO_FILTER);
  const [equipmentFilter, setEquipmentFilter] = useState<string>(NO_FILTER);
  const [query, setQuery] = useState("");

  const reset = () => {
    setTypeFilter("all");
    setMuscleFilter(NO_FILTER);
    setEquipmentFilter(NO_FILTER);
    setQuery("");
  };

  const apply = (exercises: readonly Exercise[]): Exercise[] =>
    filterExercises(exercises, {
      type: typeFilter,
      muscleGroupId: muscleFilter === NO_FILTER ? null : muscleFilter,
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

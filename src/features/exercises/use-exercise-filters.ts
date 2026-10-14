"use client";

import { useState } from "react";
import type { Exercise } from "@/lib/db-types";
import { filterExercises, type ExerciseTypeFilter } from "./logic/filter-exercises";

export interface ExerciseFilters {
  typeFilter: ExerciseTypeFilter;
  setTypeFilter: (next: ExerciseTypeFilter) => void;
  muscleFilter: string[];
  setMuscleFilter: (next: string[]) => void;
  equipmentFilter: string[];
  setEquipmentFilter: (next: string[]) => void;
  query: string;
  setQuery: (next: string) => void;
  /** Reset every filter to the §7.5 defaults. */
  reset: () => void;
  /** Apply all four filters to a list of exercises (alphabetical, AD-11). */
  apply: (exercises: readonly Exercise[]) => Exercise[];
}

/**
 * §7.5 picker filters — shared by the single-tap Exercise Picker and the superset
 * picker, which behave identically except for how many exercises may be chosen.
 */
export function useExerciseFilters(
  defaultMuscleGroupIds: string[],
  defaultEquipmentIds: string[] | null,
): ExerciseFilters {
  const [typeFilter, setTypeFilter] = useState<ExerciseTypeFilter>("all");
  const [muscleFilter, setMuscleFilter] = useState<string[]>(defaultMuscleGroupIds);
  const [equipmentFilter, setEquipmentFilter] = useState<string[]>(defaultEquipmentIds ?? []);
  const [query, setQuery] = useState("");

  const reset = () => {
    setTypeFilter("all");
    setMuscleFilter(defaultMuscleGroupIds);
    setEquipmentFilter(defaultEquipmentIds ?? []);
    setQuery("");
  };

  const apply = (exercises: readonly Exercise[]): Exercise[] =>
    filterExercises(exercises, {
      type: typeFilter,
      muscleGroupIds: muscleFilter,
      equipmentIds: equipmentFilter,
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

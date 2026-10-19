"use client";

import { Search } from "lucide-react";
import { Field, Input } from "@/components/ui/Input";
import { SearchableSelect, type SearchableSelectOption } from "@/components/ui/SearchableSelect";
import type { ExerciseTypeFilter } from "../logic/filter-exercises";

/** §7.5: the type filter is a single choice; "all" keeps every type. */
const TYPE_OPTIONS: Array<{ id: ExerciseTypeFilter; label: string }> = [
  { id: "all", label: "All types" },
  { id: "weight", label: "Weight Lifting" },
  { id: "cardio", label: "Cardio" },
];

/** Sentinel shared with useExerciseFilters; "all" = no filter. */
const NO_FILTER = "all";

/**
 * §7.5 the shared filter controls — free-text search plus the type, muscle-group
 * and equipment dropdowns. Muscle group and equipment are single-select; the
 * leading "All …" option clears the filter. Controlled, so the Exercise Picker
 * and the superset picker both render the exact same filters.
 */
export function ExerciseFilterControls({
  typeFilter,
  onTypeChange,
  muscleFilter,
  onMuscleChange,
  equipmentFilter,
  onEquipmentChange,
  query,
  onQueryChange,
  muscleGroupOptions,
  equipmentOptions,
  focusMuscleGroupIds,
}: {
  typeFilter: ExerciseTypeFilter;
  onTypeChange: (next: ExerciseTypeFilter) => void;
  muscleFilter: string;
  onMuscleChange: (next: string) => void;
  equipmentFilter: string;
  onEquipmentChange: (next: string) => void;
  query: string;
  onQueryChange: (next: string) => void;
  muscleGroupOptions: SearchableSelectOption[];
  equipmentOptions: SearchableSelectOption[];
  focusMuscleGroupIds: string[];
}) {
  // "All muscle groups" clears the filter; the focus muscle groups sit in their
  // own section at the top, with the rest below so every group stays reachable.
  const muscleOptions: SearchableSelectOption[] =
    focusMuscleGroupIds.length === 0
      ? [{ id: NO_FILTER, label: "All muscle groups" }, ...muscleGroupOptions]
      : [
          { id: NO_FILTER, label: "All muscle groups" },
          ...muscleGroupOptions
            .filter((option) => focusMuscleGroupIds.includes(option.id))
            .map((option) => ({ ...option, group: "Focus" })),
          ...muscleGroupOptions
            .filter((option) => !focusMuscleGroupIds.includes(option.id))
            .map((option) => ({ ...option, group: "Other muscle groups" })),
        ];

  return (
    <>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        />
        <Input
          type="search"
          value={query}
          aria-label="Search exercises"
          placeholder="Search exercises…"
          onChange={(event) => onQueryChange(event.target.value)}
          className="pl-9"
        />
      </div>

      <div className="space-y-3">
        <Field label="Type" htmlFor="picker-type">
          <SearchableSelect
            id="picker-type"
            options={TYPE_OPTIONS}
            value={typeFilter}
            onChange={(next) => onTypeChange(next as ExerciseTypeFilter)}
          />
        </Field>

        <Field label="Muscle group" htmlFor="picker-muscle">
          <SearchableSelect
            id="picker-muscle"
            options={muscleOptions}
            value={muscleFilter}
            onChange={onMuscleChange}
            placeholder="All muscle groups"
            emptyLabel="No muscle groups yet"
          />
        </Field>

        <Field label="Equipment" htmlFor="picker-equipment">
          <SearchableSelect
            id="picker-equipment"
            options={[{ id: NO_FILTER, label: "All equipment" }, ...equipmentOptions]}
            value={equipmentFilter}
            onChange={onEquipmentChange}
            placeholder="All equipment"
            emptyLabel="No equipment yet"
          />
        </Field>
      </div>
    </>
  );
}

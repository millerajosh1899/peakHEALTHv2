"use client";

import { Search } from "lucide-react";
import { Field, Input } from "@/components/ui/Input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/MultiSelect";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import type { ExerciseTypeFilter } from "../logic/filter-exercises";

/** §7.5: the type filter is a single choice; "all" keeps every type. */
const TYPE_OPTIONS: Array<{ id: ExerciseTypeFilter; label: string }> = [
  { id: "all", label: "All types" },
  { id: "weight", label: "Weight Lifting" },
  { id: "cardio", label: "Cardio" },
];

/**
 * §7.5 the shared filter controls — free-text search plus the type, muscle-group
 * and equipment dropdowns. Controlled, so the Exercise Picker and the superset
 * picker both render the exact same filters.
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
  defaultMuscleGroupIds,
  defaultEquipmentIds,
}: {
  typeFilter: ExerciseTypeFilter;
  onTypeChange: (next: ExerciseTypeFilter) => void;
  muscleFilter: string[];
  onMuscleChange: (next: string[]) => void;
  equipmentFilter: string[];
  onEquipmentChange: (next: string[]) => void;
  query: string;
  onQueryChange: (next: string) => void;
  muscleGroupOptions: MultiSelectOption[];
  equipmentOptions: MultiSelectOption[];
  defaultMuscleGroupIds: string[];
  defaultEquipmentIds: string[] | null;
}) {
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
          <MultiSelect
            id="picker-muscle"
            options={muscleGroupOptions}
            selected={muscleFilter}
            onChange={onMuscleChange}
            placeholder="All muscle groups"
            searchable
            baseline={defaultMuscleGroupIds}
            emptyLabel="Add muscle groups in Settings first"
          />
        </Field>

        <Field label="Equipment" htmlFor="picker-equipment">
          <MultiSelect
            id="picker-equipment"
            options={equipmentOptions}
            selected={equipmentFilter}
            onChange={onEquipmentChange}
            placeholder="All equipment"
            searchable
            baseline={defaultEquipmentIds ?? []}
            emptyLabel="Add equipment in Settings first"
          />
        </Field>
      </div>
    </>
  );
}

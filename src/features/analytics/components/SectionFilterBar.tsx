"use client";

import { FilterSelect, type FilterOption } from "@/components/ui/FilterSelect";
import { DateRangeControl, GrainControl } from "./DateRangeControl";
import type { SectionState } from "../useSectionState";

export type FilterKey =
  | "date"
  | "gym"
  | "split"
  | "exercise"
  | "muscle"
  | "equipment"
  | "setType"
  | "grain";

export interface FilterOptions {
  gyms: FilterOption[];
  splitDays: FilterOption[];
  exercises: FilterOption[];
  muscleGroups: FilterOption[];
  equipment: FilterOption[];
  setTypes: FilterOption[];
}

/**
 * §7.8: each dashboard has "its own filter bar (only the filters that apply to
 * it)".
 *
 * The section declares which keys it wants, so A6 never shows a muscle-group
 * filter and A8 shows only a date range.
 *
 * v5: one 20px band under the header, with the date and grain rows on one line
 * where they fit, so a section does not open with three stacked blocks.
 */
export function SectionFilterBar({
  sectionId,
  show,
  state,
  onChange,
  options,
}: {
  sectionId: string;
  show: FilterKey[];
  state: SectionState;
  onChange: (patch: Partial<SectionState>) => void;
  options: FilterOptions;
}) {
  const has = (key: FilterKey) => show.includes(key);

  return (
    <div className="space-y-4 border-b border-hairline px-5 py-4">
      {(has("date") || has("grain")) && (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
          {has("date") && <DateRangeControl state={state} onChange={onChange} />}
          {has("grain") && <GrainControl state={state} onChange={onChange} />}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {has("gym") && (
          <FilterSelect
            id={`${sectionId}-gym`}
            label="Gym"
            anyLabel="Any gym"
            value={state.gymId}
            options={options.gyms}
            onChange={(gymId) => onChange({ gymId })}
          />
        )}
        {has("split") && (
          <FilterSelect
            id={`${sectionId}-split`}
            label="Split day"
            anyLabel="Any split day"
            value={state.splitDayId}
            options={options.splitDays}
            onChange={(splitDayId) => onChange({ splitDayId })}
          />
        )}
        {has("exercise") && (
          <FilterSelect
            id={`${sectionId}-exercise`}
            label="Exercise"
            anyLabel="Any exercise"
            value={state.exerciseId}
            options={options.exercises}
            onChange={(exerciseId) => onChange({ exerciseId })}
          />
        )}
        {has("muscle") && (
          <FilterSelect
            id={`${sectionId}-muscle`}
            label="Muscle group"
            anyLabel="Any muscle group"
            value={state.muscleGroupId}
            options={options.muscleGroups}
            onChange={(muscleGroupId) => onChange({ muscleGroupId })}
          />
        )}
        {has("equipment") && (
          <FilterSelect
            id={`${sectionId}-equipment`}
            label="Equipment"
            anyLabel="Any equipment"
            value={state.equipmentId}
            options={options.equipment}
            onChange={(equipmentId) => onChange({ equipmentId })}
          />
        )}
        {has("setType") && (
          <FilterSelect
            id={`${sectionId}-set-type`}
            label="Set type"
            anyLabel="Any set type"
            value={state.setTypeId}
            options={options.setTypes}
            onChange={(setTypeId) => onChange({ setTypeId })}
          />
        )}
      </div>
    </div>
  );
}

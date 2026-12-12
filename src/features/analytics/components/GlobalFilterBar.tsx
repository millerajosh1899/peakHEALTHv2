"use client";

import { useState } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FilterSelect } from "@/components/ui/FilterSelect";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { RANGE_PRESETS } from "../logic/date-range";
import type { SectionState } from "../useSectionState";
import { PresetButton } from "./PresetButton";
import type { FilterOptions } from "./SectionFilterBar";

/** §7.8 the dashboard-wide date-range + filter controls that scope the KPIs. */
export function GlobalFilterBar({
  state,
  onChange,
  options,
}: {
  state: SectionState;
  onChange: (patch: Partial<SectionState>) => void;
  options: FilterOptions;
}) {
  const [open, setOpen] = useState(false);

  const activeCount = [
    state.gymId,
    state.splitDayId,
    state.exerciseId,
    state.muscleGroupId,
    state.equipmentId,
    state.setTypeId,
  ].filter(Boolean).length;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-1">
        {RANGE_PRESETS.map((preset) => (
          <PresetButton
            key={preset}
            active={state.preset === preset}
            onClick={() => onChange({ preset, from: null, to: null })}
          >
            {preset}
          </PresetButton>
        ))}
      </div>

      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Filter aria-hidden className="h-4 w-4" strokeWidth={1.5} />
        Filters
        {activeCount > 0 && (
          <span className="tnum ml-1 rounded-tag bg-raised px-1.5 font-mono text-xs text-muted">
            {activeCount}
          </span>
        )}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title="Dashboard filters"
          description="Scope the overview cards and drill-downs"
        >
          <div className="space-y-3">
            <FilterSelect
              id="global-gym"
              label="Gym"
              anyLabel="Any gym"
              value={state.gymId}
              options={options.gyms}
              onChange={(gymId) => onChange({ gymId })}
            />
            <FilterSelect
              id="global-split"
              label="Split day"
              anyLabel="Any split day"
              value={state.splitDayId}
              options={options.splitDays}
              onChange={(splitDayId) => onChange({ splitDayId })}
            />
            <FilterSelect
              id="global-exercise"
              label="Exercise"
              anyLabel="Any exercise"
              value={state.exerciseId}
              options={options.exercises}
              onChange={(exerciseId) => onChange({ exerciseId })}
            />
            <FilterSelect
              id="global-muscle"
              label="Muscle group"
              anyLabel="Any muscle group"
              value={state.muscleGroupId}
              options={options.muscleGroups}
              onChange={(muscleGroupId) => onChange({ muscleGroupId })}
            />
            <FilterSelect
              id="global-equipment"
              label="Equipment"
              anyLabel="Any equipment"
              value={state.equipmentId}
              options={options.equipment}
              onChange={(equipmentId) => onChange({ equipmentId })}
            />
            <FilterSelect
              id="global-set-type"
              label="Set type"
              anyLabel="Any set type"
              value={state.setTypeId}
              options={options.setTypes}
              onChange={(setTypeId) => onChange({ setTypeId })}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

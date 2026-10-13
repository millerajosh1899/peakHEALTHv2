"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { Switch } from "@/components/ui/Switch";
import { EMPTY_FILTERS, type HistoryFilters } from "../logic/filters";
import { FilterSelect, type FilterOption } from "@/components/ui/FilterSelect";

export type { FilterOption };

/**
 * §7.7 filter sheet: date range, gym, focus/split day, exercise, muscle group and
 * "has PR".
 *
 * Edits apply to a local draft, so a long history list only re-filters when the
 * user taps Apply.
 */
export function HistoryFiltersSheet({
  open,
  onOpenChange,
  filters,
  onApply,
  gyms,
  splitDays,
  exercises,
  muscleGroups,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: HistoryFilters;
  onApply: (next: HistoryFilters) => void;
  gyms: FilterOption[];
  splitDays: FilterOption[];
  exercises: FilterOption[];
  muscleGroups: FilterOption[];
}) {
  const [draft, setDraft] = useState<HistoryFilters>(filters);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        // Re-seed the draft from the applied filters on every open.
        if (next) setDraft(filters);
        onOpenChange(next);
      }}
    >
      <SheetContent title="Filter history" description="All filters combine.">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            onApply(draft);
            onOpenChange(false);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" htmlFor="filter-from">
              <Input
                id="filter-from"
                type="date"
                value={draft.from ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, from: event.target.value || null }))
                }
              />
            </Field>
            <Field label="To" htmlFor="filter-to">
              <Input
                id="filter-to"
                type="date"
                value={draft.to ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, to: event.target.value || null }))
                }
              />
            </Field>
          </div>

          <FilterSelect
            id="filter-gym"
            label="Gym"
            anyLabel="Any gym"
            value={draft.gymId}
            options={gyms}
            onChange={(gymId) => setDraft((current) => ({ ...current, gymId }))}
          />
          <FilterSelect
            id="filter-split"
            label="Focus / split day"
            anyLabel="Any focus"
            value={draft.splitDayId}
            options={splitDays}
            onChange={(splitDayId) => setDraft((current) => ({ ...current, splitDayId }))}
          />
          <FilterSelect
            id="filter-exercise"
            label="Exercise"
            anyLabel="Any exercise"
            value={draft.exerciseId}
            options={exercises}
            onChange={(exerciseId) => setDraft((current) => ({ ...current, exerciseId }))}
          />
          <FilterSelect
            id="filter-muscle"
            label="Muscle group"
            anyLabel="Any muscle group"
            value={draft.muscleGroupId}
            options={muscleGroups}
            onChange={(muscleGroupId) =>
              setDraft((current) => ({ ...current, muscleGroupId }))
            }
          />

          <span className="flex items-center justify-between gap-3">
            <span className="text-sm">Only workouts with a PR</span>
            <Switch
              checked={draft.hasPr}
              aria-label="Only show workouts with a PR"
              onCheckedChange={(checked) =>
                setDraft((current) => ({ ...current, hasPr: checked }))
              }
            />
          </span>

          <div className="flex justify-between gap-2">
            <Button type="button" variant="ghost" onClick={() => setDraft(EMPTY_FILTERS)}>
              Clear all
            </Button>
            <Button type="submit">Apply filters</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

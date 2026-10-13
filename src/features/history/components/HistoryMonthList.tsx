"use client";

import { HistoryCard } from "./HistoryCard";
import { formatDateMedium } from "@/lib/dates";
import type { WeightUnit } from "@/lib/db-types";
import type { HistoryEntry } from "../repo";

export interface HistoryMonth {
  monthKey: string;
  entries: HistoryEntry[];
}

/**
 * Apply the paging window across month groups, purely.
 *
 * Written as a `reduce` rather than a mutating counter so nothing is reassigned
 * during render.
 */
function takeVisible(months: HistoryMonth[], visible: number): HistoryMonth[] {
  return months
    .reduce<{ remaining: number; out: HistoryMonth[] }>(
      (accumulator, month) => {
        if (accumulator.remaining <= 0) return accumulator;
        const entries = month.entries.slice(0, accumulator.remaining);
        if (entries.length === 0) return accumulator;
        return {
          remaining: accumulator.remaining - entries.length,
          out: [...accumulator.out, { monthKey: month.monthKey, entries }],
        };
      },
      { remaining: visible, out: [] },
    )
    .out;
}

/**
 * The month-grouped, paged list (§7.7).
 *
 * The paging window is applied here rather than in the page, so the page only
 * deals with data loading and layout.
 */
export function HistoryMonthList({
  months,
  visible,
  unit,
  muscleGroupNames,
  selected,
  onToggleSelected,
}: {
  months: HistoryMonth[];
  /** How many cards the infinite-scroll window has revealed. */
  visible: number;
  unit: WeightUnit;
  muscleGroupNames: Record<string, string>;
  selected: string[];
  onToggleSelected: (workoutId: string) => void;
}) {
  const slices = takeVisible(months, visible);

  return (
    <>
      {slices.map((month) => (
        <section key={month.monthKey}>
          <h2 className="pt-3 text-xs font-semibold uppercase tracking-wider text-muted">
            {formatDateMedium(`${month.monthKey}-01T12:00:00.000Z`).replace(/^\w+ /, "")}
          </h2>
          <div className="mt-2 space-y-2">
            {month.entries.map((entry) => (
              <HistoryCard
                key={entry.workout.id}
                entry={entry}
                unit={unit}
                muscleGroupNames={muscleGroupNames}
                selectable
                selected={selected.includes(entry.workout.id)}
                onToggleSelected={() => onToggleSelected(entry.workout.id)}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}


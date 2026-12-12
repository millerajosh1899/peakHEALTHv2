"use client";

import { StatTile } from "@/components/ui/StatTile";
import { localDayKey } from "@/lib/dates";
import type { PrRecord, WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";
import type { AnalyticsFilters, SetFact } from "../logic/flatten";

/**
 * §7.8 overview KPI cards, scoped to the dashboard-wide filters.
 *
 * v5: four numbers and nothing else. The mini bars that used to fill every tile
 * were decoration; the one chart below this row does that job properly.
 */
export function AnalyticsKpis({
  facts,
  prRecords,
  unit,
  filters,
}: {
  facts: SetFact[];
  prRecords: PrRecord[];
  unit: WeightUnit;
  filters: AnalyticsFilters;
}) {
  let volume = 0;
  let reps = 0;
  const workoutIds = new Set<string>();

  for (const fact of facts) {
    volume += fact.volume;
    reps += fact.reps;
    workoutIds.add(fact.workoutId);
  }

  const inRange = (day: string) =>
    (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to);
  const prCount = prRecords.filter((record) => inRange(localDayKey(record.achieved_at))).length;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatTile label="Workouts" value={workoutIds.size} />
      <StatTile label={`Volume (${unit})`} value={formatWeight(volume, unit)} />
      <StatTile label="Reps" value={reps} />
      <StatTile label="PRs" value={prCount} />
    </div>
  );
}

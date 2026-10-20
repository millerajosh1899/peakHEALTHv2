"use client";

import { CalendarDays, Dumbbell, Repeat, Trophy } from "lucide-react";
import { StatTile } from "@/components/ui/StatTile";
import { localDayKey } from "@/lib/dates";
import type { PrRecord, WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";
import type { AnalyticsFilters, SetFact } from "../logic/flatten";

/** Bucket a local day key into a Monday-based week key, for the mini bars. */
function weekStart(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);
  return date.toISOString().slice(0, 10);
}

function sortedSeries(buckets: Map<string, number>): number[] {
  return [...buckets.keys()].sort().map((key) => buckets.get(key) as number);
}

/** A tiny row of accent-gradient bars; decorative. */
function MiniBars({ values }: { values: number[] }) {
  if (values.length === 0) return null;
  const max = Math.max(...values, 1);
  return (
    <div aria-hidden className="flex h-10 items-end gap-[2px]">
      {values.map((value, index) => (
        <span
          key={index}
          className="flex-1 rounded-sm opacity-85 [background-image:var(--accent-gradient)]"
          style={{ height: `${Math.max(8, (value / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

/** §7.8 overview KPI cards, scoped to the dashboard-wide filters. */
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
  const volumeByWeek = new Map<string, number>();
  const repsByWeek = new Map<string, number>();
  const workoutsByWeek = new Map<string, Set<string>>();

  for (const fact of facts) {
    volume += fact.volume;
    reps += fact.reps;
    workoutIds.add(fact.workoutId);
    const week = weekStart(fact.day);
    volumeByWeek.set(week, (volumeByWeek.get(week) ?? 0) + fact.volume);
    repsByWeek.set(week, (repsByWeek.get(week) ?? 0) + fact.reps);
    const set = workoutsByWeek.get(week) ?? new Set<string>();
    set.add(fact.workoutId);
    workoutsByWeek.set(week, set);
  }

  const inRange = (day: string) =>
    (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to);
  const prCount = prRecords.filter((record) => inRange(localDayKey(record.achieved_at))).length;

  const workoutSeries = [...workoutsByWeek.keys()]
    .sort()
    .map((week) => (workoutsByWeek.get(week) as Set<string>).size);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatTile
        label="Workouts"
        value={workoutIds.size}
        icon={CalendarDays}
        footer={<MiniBars values={workoutSeries} />}
      />
      <StatTile
        label={`Volume (${unit})`}
        value={formatWeight(volume, unit)}
        icon={Dumbbell}
        footer={<MiniBars values={sortedSeries(volumeByWeek)} />}
      />
      <StatTile
        label="Reps"
        value={reps}
        icon={Repeat}
        footer={<MiniBars values={sortedSeries(repsByWeek)} />}
      />
      <StatTile label="PRs" value={prCount} icon={Trophy} tone="gold" />
    </div>
  );
}

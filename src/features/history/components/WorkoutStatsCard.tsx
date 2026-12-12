"use client";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  MetricLabel,
  MetricValue,
} from "@/components/ui/Card";
import type { WeightUnit } from "@/lib/db-types";
import { formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { SetTotals } from "@/features/workout/logic/totals";

/**
 * §7.7 overview stats header: date and start time live in the page header, so
 * this renders duration, volume, sets, reps and the muscle distribution.
 */
export function WorkoutStatsCard({
  totals,
  durationSeconds,
  unit,
  distribution,
}: {
  totals: SetTotals;
  durationSeconds: number | null;
  unit: WeightUnit;
  /** Rows of {name, volume}, already sorted heaviest first. */
  distribution: Array<{ name: string; volume: number }>;
}) {
  const total = distribution.reduce((sum, row) => sum + row.volume, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Stats</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <MetricLabel>Duration</MetricLabel>
            <MetricValue className="mt-1">{formatDuration(durationSeconds)}</MetricValue>
          </div>
          <div>
            <MetricLabel>Volume ({unit})</MetricLabel>
            <MetricValue className="mt-1">{formatWeight(totals.volume, unit)}</MetricValue>
          </div>
          <div>
            <MetricLabel>Sets</MetricLabel>
            <MetricValue className="mt-1">{totals.completedSets}</MetricValue>
          </div>
          <div>
            <MetricLabel>Reps</MetricLabel>
            <MetricValue className="mt-1">{totals.reps}</MetricValue>
          </div>
        </dl>

        {distribution.length > 0 && (
          <ul className="mt-5 space-y-2.5">
            {distribution.map((row) => {
              const percent = total > 0 ? (row.volume / total) * 100 : 0;
              return (
                <li key={row.name}>
                  <div className="flex items-center justify-between text-xs">
                    <span>{row.name}</span>
                    <span className="tnum font-mono text-muted">{percent.toFixed(1)}%</span>
                  </div>
                  {/* §11: the segmented "ledger bar". */}
                  <div className="mt-1 h-1.5 overflow-hidden rounded-tag bg-raised">
                    <div
                      className="h-full rounded-tag bg-accent"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

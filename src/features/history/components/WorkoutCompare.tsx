"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatDateShort, formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { WeightUnit } from "@/lib/db-types";
import type { HistoryEntry } from "../repo";

/**
 * §7.7 Compare view: "When **two workouts** are selected, a Compare view shows a
 * side-by-side stats table and per-exercise best sets."
 */
export function WorkoutCompare({
  left,
  right,
  unit,
}: {
  left: HistoryEntry;
  right: HistoryEntry;
  unit: WeightUnit;
}) {
  const rows: Array<{ label: string; a: string; b: string }> = [
    {
      label: "Date",
      a: formatDateShort(left.workout.started_at),
      b: formatDateShort(right.workout.started_at),
    },
    { label: "Focus", a: left.workout.focus_label, b: right.workout.focus_label },
    { label: "Gym", a: left.gymName ?? "—", b: right.gymName ?? "—" },
    {
      label: "Duration",
      a: formatDuration(left.workout.duration_seconds),
      b: formatDuration(right.workout.duration_seconds),
    },
    {
      label: `Volume (${unit})`,
      a: formatWeight(left.summary.volume, unit),
      b: formatWeight(right.summary.volume, unit),
    },
    {
      label: "Sets",
      a: String(left.summary.completedSets),
      b: String(right.summary.completedSets),
    },
    { label: "Reps", a: String(left.summary.reps), b: String(right.summary.reps) },
    {
      label: "Exercises",
      a: String(left.summary.exerciseCount),
      b: String(right.summary.exerciseCount),
    },
    { label: "PRs", a: String(left.summary.prCount), b: String(right.summary.prCount) },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Compare</CardTitle>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted">
              <th scope="col" className="pb-2 pt-1 text-left font-medium">
                Metric
              </th>
              <th scope="col" className="pb-2 pt-1 text-right font-medium">
                {left.workout.focus_label}
              </th>
              <th scope="col" className="pb-2 pt-1 text-right font-medium">
                {right.workout.focus_label}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="h-10 text-left font-normal text-muted">
                  {row.label}
                </th>
                <td className="tnum h-10 text-right font-mono text-[13px]">{row.a}</td>
                <td className="tnum h-10 text-right font-mono text-[13px]">{row.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

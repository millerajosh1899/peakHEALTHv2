"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/ui/ChartFrame";
import { DataTable, type Column } from "@/components/ui/DataTable";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { WeightUnit } from "@/lib/db-types";
import { formatDateShort, formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { WorkoutMetricRow } from "../../logic/aggregations";

/**
 * A4 Workout Metrics.
 *
 * Chart: bars for volume, duration and reps per workout.
 * Table: date, focus, gym, duration, volume, sets, reps.
 *
 * §7.8: a workout with `duration_seconds = null` renders as "—" and is excluded
 * from the duration bars.
 */
export function WorkoutMetricsPanel({
  rows,
  view,
  unit,
  durations,
  focusByWorkout,
  metric,
  onMetricChange,
}: {
  rows: WorkoutMetricRow[];
  view: AnalyticsView;
  unit: WeightUnit;
  durations: Map<string, number | null>;
  focusByWorkout: Map<string, string>;
  metric: "volume" | "duration" | "reps";
  onMetricChange: (next: "volume" | "duration" | "reps") => void;
}) {
  const chartData = rows.map((row) => ({
    ...row,
    duration: durations.get(row.workoutId) ?? null,
  }));

  const columns: Array<Column<(typeof chartData)[number]>> = [
    { key: "day", label: "Date", render: (row) => formatDateShort(row.day) },
    {
      key: "focus",
      label: "Focus",
      render: (row) => focusByWorkout.get(row.workoutId) ?? "—",
    },
    {
      key: "duration",
      label: "Duration",
      align: "right",
      render: (row) => formatDuration(row.duration),
    },
    {
      key: "volume",
      label: `Volume (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.volume, unit),
    },
    { key: "sets", label: "Sets", align: "right" },
    { key: "reps", label: "Reps", align: "right" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {(["volume", "duration", "reps"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={metric === key}
            onClick={() => onMetricChange(key)}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium capitalize ${
              metric === key
                ? "border-accent bg-accent-soft text-accent"
                : "border-hairline text-muted hover:text-fg"
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {view === "chart" ? (
        <ChartFrame isEmpty={rows.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
              <CartesianGrid stroke="var(--hairline)" vertical={false} />
              <XAxis
                dataKey="day"
                tickFormatter={(value: string) => formatDateShort(value)}
                stroke="var(--muted)"
                fontSize={11}
                minTickGap={24}
              />
              <YAxis stroke="var(--muted)" fontSize={11} width={48} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--hairline)",
                  borderRadius: 12,
                  fontSize: 12,
                }}
                labelFormatter={(value) => formatDateShort(String(value))}
              />
              <Bar dataKey={metric} fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      ) : (
        <DataTable
          columns={columns}
          rows={chartData}
          getRowKey={(row) => row.workoutId}
          emptyTitle="No workouts in this range"
        />
      )}
    </div>
  );
}

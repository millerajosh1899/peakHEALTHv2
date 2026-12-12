"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { CHART_AXIS, CHART_GRID, CHART_TOOLTIP_STYLE } from "../chartTheme";
import { PresetButton } from "../PresetButton";

const METRICS = [
  { key: "volume", label: "Volume" },
  { key: "duration", label: "Duration" },
  { key: "reps", label: "Reps" },
] as const;

/**
 * A4 Workout Metrics.
 *
 * Chart: one bar per workout for the chosen metric, in a neutral step, with the
 * most recent workout in the accent — the current period is the one that
 * matters. Table: date, focus, duration, volume, sets, reps.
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
  const lastIndex = chartData.length - 1;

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
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {METRICS.map((entry) => (
          <PresetButton
            key={entry.key}
            active={metric === entry.key}
            onClick={() => onMetricChange(entry.key)}
          >
            {entry.label}
          </PresetButton>
        ))}
      </div>

      {view === "chart" ? (
        <ChartFrame isEmpty={rows.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis
                dataKey="day"
                tickFormatter={(value: string) => formatDateShort(value)}
                minTickGap={28}
                {...CHART_AXIS}
              />
              <YAxis width={44} {...CHART_AXIS} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                cursor={{ fill: "var(--raised)" }}
                labelFormatter={(value) => formatDateShort(String(value))}
              />
              <Bar dataKey={metric} radius={[3, 3, 0, 0]}>
                {chartData.map((row, index) => (
                  <Cell
                    key={row.workoutId}
                    fill={index === lastIndex ? "var(--accent)" : "var(--chart-3)"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      ) : (
        <DataTable
          columns={columns}
          rows={chartData}
          getRowKey={(row) => row.workoutId}
          emptyTitle="No workouts in this range"
          emptyDescription="Try a wider date range or another filter"
        />
      )}
    </div>
  );
}

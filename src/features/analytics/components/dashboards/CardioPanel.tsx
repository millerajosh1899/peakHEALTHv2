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
import { formatDuration } from "@/lib/dates";
import type { CardioRow } from "../../logic/aggregations-load";
import { CHART_AXIS, CHART_GRID, CHART_TOOLTIP_STYLE } from "../chartTheme";

/**
 * A7 Cardio.
 *
 * Chart: duration in the accent, distance in a neutral step, one group per
 * period and exercise. Table: period, exercise, duration, distance, average
 * speed.
 */
export function CardioPanel({
  rows,
  view,
  exerciseNames,
}: {
  rows: CardioRow[];
  view: AnalyticsView;
  exerciseNames: Record<string, string>;
}) {
  const chartData = rows.map((row) => ({
    ...row,
    label: `${row.period} · ${exerciseNames[row.exerciseId] ?? "Unknown"}`,
  }));

  const columns: Array<Column<(typeof chartData)[number]>> = [
    { key: "period", label: "Period" },
    {
      key: "exerciseId",
      label: "Exercise",
      render: (row) => exerciseNames[row.exerciseId] ?? "Unknown",
    },
    {
      key: "duration",
      label: "Duration",
      align: "right",
      render: (row) => formatDuration(row.duration),
    },
    { key: "distance", label: "Distance", align: "right" },
    {
      key: "avgSpeed",
      label: "Avg speed",
      align: "right",
      render: (row) => (row.avgSpeed === null ? "—" : row.avgSpeed.toFixed(2)),
    },
  ];

  return view === "table" ? (
    <DataTable
      columns={columns}
      rows={chartData}
      getRowKey={(row) => `${row.period}-${row.exerciseId}`}
      emptyTitle="No cardio in this range"
      emptyDescription="Try a wider date range or another filter"
    />
  ) : (
    <ChartFrame isEmpty={rows.length === 0} height={300}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 36, left: -8 }}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis
            dataKey="label"
            angle={-32}
            textAnchor="end"
            height={54}
            interval={0}
            tick={{ fill: "var(--muted)", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis width={44} {...CHART_AXIS} />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            cursor={{ fill: "var(--raised)" }}
            formatter={(value, name) =>
              name === "duration"
                ? [formatDuration(Number(value)), "Duration"]
                : [Number(value), "Distance"]
            }
          />
          <Bar dataKey="duration" name="duration" fill="var(--accent)" radius={[3, 3, 0, 0]} />
          <Bar dataKey="distance" name="distance" fill="var(--chart-4)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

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

/**
 * A7 Cardio.
 *
 * Chart: bars for duration and distance per period. Table: period, exercise,
 * duration, distance, average speed.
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
    />
  ) : (
    <ChartFrame isEmpty={rows.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 40, left: -12 }}>
          <CartesianGrid stroke="var(--hairline)" vertical={false} />
          <XAxis
            dataKey="label"
            stroke="var(--muted)"
            fontSize={10}
            angle={-35}
            textAnchor="end"
            height={56}
            interval={0}
          />
          <YAxis stroke="var(--muted)" fontSize={11} width={48} />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--hairline)",
              borderRadius: 12,
              fontSize: 12,
            }}
            formatter={(value, name) =>
              name === "duration"
                ? [formatDuration(Number(value)), "Duration"]
                : [Number(value), "Distance"]
            }
          />
          <Bar dataKey="duration" name="duration" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="distance" name="distance" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

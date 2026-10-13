"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/ui/ChartFrame";
import { DataTable, type Column } from "@/components/ui/DataTable";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { WeightUnit } from "@/lib/db-types";
import { formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { TrainingLoadRow } from "../../logic/aggregations-load";

/**
 * A5 Training Load Trends.
 *
 * Chart: bars plus a line for workouts, volume and reps per period.
 * Table: period, workouts, volume, reps, sets, average duration.
 *
 * §7.8: workouts with no recorded duration are excluded from the average, so a
 * period where none recorded one shows "—".
 */
export function TrainingLoadPanel({
  rows,
  view,
  unit,
}: {
  rows: TrainingLoadRow[];
  view: AnalyticsView;
  unit: WeightUnit;
}) {
  const columns: Array<Column<TrainingLoadRow>> = [
    { key: "period", label: "Period" },
    { key: "workouts", label: "Workouts", align: "right" },
    {
      key: "volume",
      label: `Volume (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.volume, unit),
    },
    { key: "reps", label: "Reps", align: "right" },
    { key: "sets", label: "Sets", align: "right" },
    {
      key: "avgDuration",
      label: "Avg duration",
      align: "right",
      render: (row) => formatDuration(row.avgDuration),
    },
  ];

  return view === "table" ? (
    <DataTable
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.period}
      emptyTitle="No training in this range"
    />
  ) : (
    <ChartFrame isEmpty={rows.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid stroke="var(--hairline)" vertical={false} />
          <XAxis dataKey="period" stroke="var(--muted)" fontSize={11} minTickGap={16} />
          <YAxis stroke="var(--muted)" fontSize={11} width={48} />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--hairline)",
              borderRadius: 12,
              fontSize: 12,
            }}
          />
          <Bar dataKey="volume" name="Volume" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="reps" name="Reps" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
          <Line
            type="monotone"
            dataKey="workouts"
            name="Workouts"
            stroke="var(--chart-2)"
            strokeWidth={2}
            dot={{ r: 2 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

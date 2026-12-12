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
import { CHART_AXIS, CHART_GRID, CHART_TOOLTIP_STYLE } from "../chartTheme";

/**
 * A5 Training Load Trends.
 *
 * Chart: volume in the accent, reps in a neutral step and the workout count as a
 * grey line, so the three scales read as one story. Table: period, workouts,
 * volume, reps, sets, average duration.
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
      emptyDescription="Try a wider date range or another filter"
    />
  ) : (
    <ChartFrame isEmpty={rows.length === 0} height={300}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis dataKey="period" minTickGap={16} {...CHART_AXIS} />
          <YAxis width={44} {...CHART_AXIS} />
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: "var(--raised)" }} />
          <Bar dataKey="volume" name="Volume" fill="var(--accent)" radius={[3, 3, 0, 0]} />
          <Bar dataKey="reps" name="Reps" fill="var(--chart-4)" radius={[3, 3, 0, 0]} />
          <Line
            type="monotone"
            dataKey="workouts"
            name="Workouts"
            stroke="var(--muted)"
            strokeWidth={1.5}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

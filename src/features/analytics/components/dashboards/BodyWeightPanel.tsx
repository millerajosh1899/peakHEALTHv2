"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/ui/ChartFrame";
import { DataTable, type Column } from "@/components/ui/DataTable";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { BodyWeightPoint } from "../../logic/body-weight";

/**
 * A8 Body Weight Trend.
 *
 * Chart: a line of raw entries (shown as dots) plus the 7-day rolling average.
 * Table: date, weight, 7-day average.
 *
 * The rolling average is computed in `logic/body-weight.ts`, where multiple
 * entries on one day are averaged first (§7.8).
 */
export function BodyWeightPanel({
  points,
  view,
  unit,
}: {
  points: BodyWeightPoint[];
  view: AnalyticsView;
  unit: WeightUnit;
}) {
  const columns: Array<Column<BodyWeightPoint>> = [
    { key: "day", label: "Date", render: (row) => formatDateShort(row.day) },
    {
      key: "weight",
      label: `Weight (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.weight, unit),
    },
    {
      key: "average",
      label: "7-day avg",
      align: "right",
      render: (row) => formatWeight(row.average, unit),
    },
    { key: "entries", label: "Entries", align: "right" },
  ];

  return view === "table" ? (
    <DataTable
      columns={columns}
      rows={points}
      getRowKey={(row) => row.day}
      emptyTitle="No body weight entries"
      emptyDescription="Log your weight from the dashboard to start this trend."
    />
  ) : (
    <ChartFrame
      isEmpty={points.length === 0}
      emptyTitle="No body weight entries"
      emptyDescription="Log your weight from the dashboard to start this trend."
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid stroke="var(--hairline)" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={(value: string) => formatDateShort(value)}
            stroke="var(--muted)"
            fontSize={11}
            minTickGap={24}
          />
          <YAxis
            stroke="var(--muted)"
            fontSize={11}
            width={48}
            // A body-weight axis should not start at zero; it hides the trend.
            domain={["dataMin - 2", "dataMax + 2"]}
          />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--hairline)",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelFormatter={(value) => formatDateShort(String(value))}
            formatter={(value, name) => [
              `${formatWeight(Number(value), unit)} ${unit}`,
              name === "average" ? "7-day average" : "Weight",
            ]}
          />
          <Line
            type="monotone"
            dataKey="weight"
            name="weight"
            stroke="var(--chart-1)"
            strokeWidth={0}
            dot={{ r: 3, fill: "var(--chart-1)" }}
          />
          <Line
            type="monotone"
            dataKey="average"
            name="average"
            stroke="var(--chart-2)"
            strokeWidth={2}
            strokeDasharray="6 3"
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

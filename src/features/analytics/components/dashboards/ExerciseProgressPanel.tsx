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
import type { WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { ExerciseSessionRow } from "../../logic/aggregations";
import { CHART_AXIS, CHART_GRID, CHART_TOOLTIP_STYLE } from "../chartTheme";
import { PresetButton } from "../PresetButton";

const SERIES = [
  { key: "bestWeight", label: "Top set" },
  { key: "e1rm", label: "e1RM" },
  { key: "volume", label: "Volume" },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

/**
 * A1 Exercise Progress.
 *
 * Chart: a line of top-set weight, e1RM or session volume, with a series toggle
 * so the three scales never fight each other on one axis. One line, one accent
 * point on the latest session, a hairline grid. Table: one row per session.
 */
export function ExerciseProgressPanel({
  rows,
  view,
  series,
  onSeriesChange,
  unit,
  gymNames,
}: {
  rows: ExerciseSessionRow[];
  view: AnalyticsView;
  series: SeriesKey;
  onSeriesChange: (next: SeriesKey) => void;
  unit: WeightUnit;
  gymNames: Record<string, string>;
}) {
  const selected = SERIES.find((entry) => entry.key === series) as (typeof SERIES)[number];
  const lastIndex = rows.length - 1;

  const columns: Array<Column<ExerciseSessionRow>> = [
    { key: "day", label: "Date", render: (row) => formatDateShort(row.day) },
    {
      key: "gymId",
      label: "Gym",
      render: (row) => (row.gymId ? (gymNames[row.gymId] ?? "—") : "—"),
    },
    {
      key: "best",
      label: "Best set",
      align: "right",
      render: (row) => `${formatWeight(row.bestWeight, unit)} × ${row.bestReps}`,
    },
    {
      key: "e1rm",
      label: "e1RM",
      align: "right",
      render: (row) => (row.e1rm === null ? "—" : formatWeight(row.e1rm, unit)),
    },
    {
      key: "volume",
      label: "Volume",
      align: "right",
      render: (row) => formatWeight(row.volume, unit),
    },
    { key: "sets", label: "Sets", align: "right" },
    { key: "reps", label: "Reps", align: "right" },
  ];

  return (
    <div className="space-y-4">
      {/* §7.8 A1: "(series toggle)". */}
      <div className="flex flex-wrap gap-1">
        {SERIES.map((entry) => (
          <PresetButton
            key={entry.key}
            active={series === entry.key}
            onClick={() => onSeriesChange(entry.key)}
          >
            {entry.label}
          </PresetButton>
        ))}
      </div>

      {view === "chart" ? (
        <ChartFrame isEmpty={rows.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 12, right: 16, bottom: 4, left: -8 }}>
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
                cursor={{ stroke: "var(--hairline)" }}
                labelFormatter={(value) => formatDateShort(String(value))}
                formatter={(value) => [value, selected.label]}
              />
              <Line
                type="monotone"
                dataKey={selected.key}
                stroke="var(--muted)"
                strokeWidth={1.5}
                connectNulls
                dot={(props: { cx?: number; cy?: number; index?: number }) => {
                  // Only the latest session carries the accent.
                  const { cx, cy, index } = props;
                  if (index !== lastIndex || cx === undefined || cy === undefined) {
                    return <g key={`dot-${index}`} />;
                  }
                  return (
                    <circle
                      key={`dot-${index}`}
                      cx={cx}
                      cy={cy}
                      r={3.5}
                      fill="var(--accent)"
                      stroke="var(--card)"
                      strokeWidth={1.5}
                    />
                  );
                }}
                activeDot={{ r: 3.5, fill: "var(--accent)", stroke: "var(--card)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          getRowKey={(row) => row.workoutId}
          emptyTitle="No sessions for this exercise"
          emptyDescription="Try a wider date range or another exercise"
        />
      )}
    </div>
  );
}

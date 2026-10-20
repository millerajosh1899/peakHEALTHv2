"use client";

import {
  Area,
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

const SERIES = [
  { key: "bestWeight", label: "Top set", color: "var(--chart-1)" },
  { key: "e1rm", label: "e1RM", color: "var(--chart-2)" },
  { key: "volume", label: "Volume", color: "var(--chart-3)" },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

/**
 * A1 Exercise Progress.
 *
 * Chart: a line of top-set weight, e1RM and session volume, with a series toggle
 * so the three different scales never fight each other on one axis.
 * Table: one row per session.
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
    <div className="space-y-3">
      {/* §7.8 A1: "(series toggle)". */}
      <div className="flex flex-wrap gap-1">
        {SERIES.map((entry) => (
          <button
            key={entry.key}
            type="button"
            aria-pressed={series === entry.key}
            onClick={() => onSeriesChange(entry.key)}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium ${
              series === entry.key
                ? "border-accent bg-accent-soft text-accent"
                : "border-hairline text-muted hover:text-fg"
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {view === "chart" ? (
        <ChartFrame isEmpty={rows.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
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
                formatter={(value) => [value, selected.label]}
              />
              <defs>
                <linearGradient id="exercise-progress-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey={selected.key}
                stroke="none"
                fill="url(#exercise-progress-fill)"
                connectNulls
              />
              <Line
                type="monotone"
                dataKey={selected.key}
                stroke={selected.color}
                strokeWidth={2}
                dot={{ r: 2 }}
                connectNulls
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
        />
      )}
    </div>
  );
}

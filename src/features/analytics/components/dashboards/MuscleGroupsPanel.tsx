"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/ui/ChartFrame";
import { DataTable, type Column } from "@/components/ui/DataTable";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";
import type { MuscleRow } from "../../logic/aggregations";

const PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

/**
 * A3 Muscle Groups.
 *
 * Chart: a stacked bar of volume per muscle per period, plus a distribution
 * donut. Table: sets, reps, volume and % share per muscle.
 *
 * §10: volume and set counts are split **evenly** across an exercise's muscle
 * groups, so the shares always add up to 100%.
 */
export function MuscleGroupsPanel({
  rows,
  byPeriod,
  view,
  unit,
  muscleNames,
}: {
  rows: MuscleRow[];
  /** Long-form rows: {period, muscleGroupId, volume}. */
  byPeriod: Array<{ period: string; muscleGroupId: string; volume: number }>;
  view: AnalyticsView;
  unit: WeightUnit;
  muscleNames: Record<string, string>;
}) {
  /** Pivot the long-form rows into one record per period for recharts. */
  const stacked = useMemo(() => {
    const periods = [...new Set(byPeriod.map((row) => row.period))].sort();
    return periods.map((period) => {
      const record: Record<string, string | number> = { period };
      for (const row of byPeriod) {
        if (row.period !== period) continue;
        record[row.muscleGroupId] = row.volume;
      }
      return record;
    });
  }, [byPeriod]);

  const muscleIds = useMemo(
    () => [...new Set(byPeriod.map((row) => row.muscleGroupId))],
    [byPeriod],
  );

  const columns: Array<Column<MuscleRow>> = [
    {
      key: "muscleGroupId",
      label: "Muscle",
      render: (row) => muscleNames[row.muscleGroupId] ?? "Unknown",
    },
    { key: "sets", label: "Sets", align: "right" },
    { key: "reps", label: "Reps", align: "right" },
    {
      key: "volume",
      label: `Volume (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.volume, unit),
    },
    {
      key: "percent",
      label: "Share",
      align: "right",
      render: (row) => `${row.percent.toFixed(1)}%`,
    },
  ];

  if (view === "table") {
    return (
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.muscleGroupId}
        emptyTitle="No muscle-group data"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-xs font-medium text-muted">Volume per muscle per period</p>
        <ChartFrame isEmpty={stacked.length === 0} height={240}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stacked} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
              <XAxis dataKey="period" stroke="var(--muted)" fontSize={11} />
              <YAxis stroke="var(--muted)" fontSize={11} width={48} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--hairline)",
                  borderRadius: 12,
                  fontSize: 12,
                }}
              />
              {muscleIds.map((muscleId, index) => (
                <Bar
                  key={muscleId}
                  dataKey={muscleId}
                  stackId="volume"
                  name={muscleNames[muscleId] ?? "Unknown"}
                  fill={PALETTE[index % PALETTE.length]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-muted">Share of total volume</p>
        <ChartFrame isEmpty={rows.length === 0} height={240}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={rows}
                dataKey="volume"
                nameKey="muscleGroupId"
                innerRadius="55%"
                outerRadius="85%"
                paddingAngle={1}
              >
                {rows.map((row, index) => (
                  <Cell key={row.muscleGroupId} fill={PALETTE[index % PALETTE.length]} />
                ))}
              </Pie>
              <Legend
                formatter={(value: string) => muscleNames[value] ?? value}
                wrapperStyle={{ fontSize: 11 }}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--hairline)",
                  borderRadius: 12,
                  fontSize: 12,
                }}
                formatter={(value) => formatWeight(Number(value), unit)}
              />
            </PieChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>
    </div>
  );
}

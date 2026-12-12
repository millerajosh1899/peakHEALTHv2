"use client";

import { useMemo } from "react";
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
import { muscleColor } from "@/lib/theme";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";
import type { MuscleRow } from "../../logic/aggregations";
import { CHART_AXIS, CHART_GRID, CHART_TOOLTIP_STYLE } from "../chartTheme";

/**
 * A3 Muscle Groups.
 *
 * Chart: one stacked bar of volume per period, each muscle a step of the grey
 * ramp, and the muscle that takes the most work all period in the accent.
 * Beside it: a ranked list of muscle shares with thin bars, which does the job
 * the old donut did without a second chart.
 * Table: sets, reps, volume and % share per muscle.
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

  // The leader is the muscle with the largest share; it is the one accented bar.
  const ranked = useMemo(
    () => [...rows].sort((a, b) => b.volume - a.volume),
    [rows],
  );
  const leaderId = ranked[0]?.muscleGroupId;
  const maxVolume = ranked[0]?.volume ?? 1;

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
        rows={ranked}
        getRowKey={(row) => row.muscleGroupId}
        emptyTitle="No muscle-group data"
        emptyDescription="Try a wider date range or another filter"
      />
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div>
        <p className="mb-3 text-xs text-muted">Volume per muscle per week</p>
        <ChartFrame isEmpty={stacked.length === 0} height={300}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stacked} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
              <CartesianGrid {...CHART_GRID} />
              <XAxis dataKey="period" minTickGap={16} {...CHART_AXIS} />
              <YAxis width={44} {...CHART_AXIS} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                cursor={{ fill: "var(--raised)" }}
                formatter={(value, name) => [
                  formatWeight(Number(value), unit),
                  muscleNames[String(name)] ?? "Unknown",
                ]}
              />
              {muscleIds.map((muscleId) => (
                <Bar
                  key={muscleId}
                  dataKey={muscleId}
                  stackId="volume"
                  name={muscleNames[muscleId] ?? "Unknown"}
                >
                  <Cell
                    fill={
                      muscleId === leaderId
                        ? "var(--accent)"
                        : muscleColor(muscleNames[muscleId] ?? muscleId)
                    }
                  />
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>

      <div>
        <p className="mb-3 text-xs text-muted">Share of total volume</p>
        {ranked.length === 0 ? (
          <p className="text-sm text-muted">No volume in this range</p>
        ) : (
          <ul className="space-y-2.5">
            {ranked.map((row) => (
              <li key={row.muscleGroupId} className="grid grid-cols-[1fr_auto] gap-x-3">
                <span className="truncate text-[13px]">
                  {muscleNames[row.muscleGroupId] ?? "Unknown"}
                </span>
                <span className="tnum font-mono text-xs text-muted">
                  {row.percent.toFixed(1)}%
                </span>
                <span className="col-span-2 mt-1.5 h-1 w-full overflow-hidden rounded-tag bg-raised">
                  <span
                    className="block h-full rounded-tag"
                    style={{
                      width: `${Math.max(2, (row.volume / maxVolume) * 100)}%`,
                      backgroundColor:
                        row.muscleGroupId === leaderId
                          ? "var(--accent)"
                          : muscleColor(muscleNames[row.muscleGroupId] ?? row.muscleGroupId),
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

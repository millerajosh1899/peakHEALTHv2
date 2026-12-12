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
import { formatWeight } from "@/lib/units";
import type { EquipmentRow } from "../../logic/aggregations-load";
import { CHART_AXIS, CHART_TOOLTIP_STYLE } from "../chartTheme";
import { PresetButton } from "../PresetButton";

const METRICS = [
  { key: "sets", label: "Sets" },
  { key: "volume", label: "Volume" },
] as const;

/**
 * A6 Equipment Usage.
 *
 * Chart: a ranked horizontal bar per piece of equipment, names read left to
 * right instead of tilted. The biggest one takes the accent. Table: equipment,
 * sessions, sets, volume. Rows with no equipment are labelled "No equipment".
 */
export function EquipmentPanel({
  rows,
  view,
  unit,
  equipmentNames,
  metric,
  onMetricChange,
}: {
  rows: EquipmentRow[];
  view: AnalyticsView;
  unit: WeightUnit;
  equipmentNames: Record<string, string>;
  metric: "sets" | "volume";
  onMetricChange: (next: "sets" | "volume") => void;
}) {
  const chartData = [...rows]
    .sort((a, b) => b[metric] - a[metric])
    .map((row) => ({
      ...row,
      label: row.equipmentId ? (equipmentNames[row.equipmentId] ?? "Unknown") : "No equipment",
    }));

  const columns: Array<Column<(typeof chartData)[number]>> = [
    { key: "label", label: "Equipment" },
    { key: "sessions", label: "Sessions", align: "right" },
    { key: "sets", label: "Sets", align: "right" },
    {
      key: "volume",
      label: `Volume (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.volume, unit),
    },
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
        <ChartFrame isEmpty={rows.length === 0} height={Math.max(240, chartData.length * 32)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 16, bottom: 4, left: 8 }}
            >
              <CartesianGrid stroke="var(--hairline)" horizontal={false} />
              <XAxis type="number" {...CHART_AXIS} />
              <YAxis
                type="category"
                dataKey="label"
                width={128}
                {...CHART_AXIS}
                tick={{ fill: "var(--muted)", fontSize: 11 }}
              />
              <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: "var(--raised)" }} />
              <Bar dataKey={metric} radius={[0, 3, 3, 0]}>
                {chartData.map((row, index) => (
                  <Cell
                    key={row.equipmentId ?? "__none__"}
                    fill={index === 0 ? "var(--accent)" : "var(--chart-3)"}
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
          getRowKey={(row) => row.equipmentId ?? "__none__"}
          emptyTitle="No equipment usage in this range"
          emptyDescription="Try a wider date range or another filter"
        />
      )}
    </div>
  );
}

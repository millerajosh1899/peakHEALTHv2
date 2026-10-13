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
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";
import type { EquipmentRow } from "../../logic/aggregations-load";

/**
 * A6 Equipment Usage.
 *
 * Chart: a bar of sets or volume per equipment. Table: equipment, sessions, sets,
 * volume. Rows with no equipment recorded are labelled "No equipment".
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
  const chartData = rows.map((row) => ({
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
    <div className="space-y-3">
      <div className="flex gap-1">
        {(["sets", "volume"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={metric === key}
            onClick={() => onMetricChange(key)}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium capitalize ${
              metric === key
                ? "border-accent bg-accent-soft text-accent"
                : "border-hairline text-muted hover:text-fg"
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {view === "chart" ? (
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
              />
              <Bar dataKey={metric} fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      ) : (
        <DataTable
          columns={columns}
          rows={chartData}
          getRowKey={(row) => row.equipmentId ?? "__none__"}
          emptyTitle="No equipment usage in this range"
        />
      )}
    </div>
  );
}

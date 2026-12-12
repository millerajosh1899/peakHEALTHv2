"use client";

import {
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/ui/ChartFrame";
import { DataTable, type Column } from "@/components/ui/DataTable";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { PrRecord, WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { prLabels } from "@/features/prs";
import { formatWeight } from "@/lib/units";
import { CHART_AXIS, CHART_TOOLTIP_STYLE } from "../chartTheme";

interface ScatterPoint {
  reps: number;
  weight: number;
  active: boolean;
  label: string;
}

/**
 * A2 PR Board & History.
 *
 * Chart: a scatter of weight against reps, with the **active** records (the
 * Pareto frontier) highlighted against the retired history.
 * Table: every PR ever set, including retired ones, with the date set, the last
 * time it was matched, and what replaced it (PR-13, PR-15).
 */
export function PrBoardPanel({
  records,
  view,
  unit,
  scopeLabel,
}: {
  records: PrRecord[];
  view: AnalyticsView;
  unit: WeightUnit;
  scopeLabel: string;
}) {
  const active = records.filter((record) => record.retired_at === null);
  const retired = records.filter((record) => record.retired_at !== null);

  const point = (record: PrRecord, isActive: boolean): ScatterPoint => ({
    reps: record.reps,
    weight: record.weight,
    active: isActive,
    label: `${formatWeight(record.weight, unit)} × ${record.reps}`,
  });

  const byId = new Map(records.map((record) => [record.id, record]));

  const columns: Array<Column<PrRecord>> = [
    {
      key: "record",
      label: "Record",
      render: (record) => `${formatWeight(record.weight, unit)} × ${record.reps}`,
    },
    {
      key: "labels",
      label: "Labels",
      render: (record) => prLabels(record).join(" + "),
    },
    { key: "scope", label: "Board", render: () => scopeLabel },
    {
      key: "achieved_at",
      label: "Date set",
      render: (record) => formatDateShort(record.achieved_at),
    },
    {
      key: "last_matched_at",
      label: "Last matched",
      render: (record) => formatDateShort(record.last_matched_at),
    },
    {
      key: "retired_at",
      label: "Replaced",
      render: (record) => (record.retired_at ? formatDateShort(record.retired_at) : "—"),
    },
    {
      key: "replaced_by_id",
      label: "Replaced by",
      render: (record) => {
        if (!record.replaced_by_id) return "—";
        const replacement = byId.get(record.replaced_by_id);
        return replacement
          ? `${formatWeight(replacement.weight, unit)} × ${replacement.reps}`
          : "—";
      },
    },
  ];

  return view === "table" ? (
    <DataTable
      columns={columns}
      rows={records}
      getRowKey={(record) => record.id}
      emptyTitle="No PRs on this board yet"
      emptyDescription="Complete a working set on this exercise to set your first PR"
    />
  ) : (
    <ChartFrame isEmpty={records.length === 0} height={300}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 12, right: 20, bottom: 12, left: -8 }}>
          <CartesianGrid stroke="var(--hairline)" />
          <XAxis
            type="number"
            dataKey="reps"
            name="Reps"
            allowDecimals={false}
            {...CHART_AXIS}
          />
          <YAxis
            type="number"
            dataKey="weight"
            name={`Weight (${unit})`}
            width={44}
            {...CHART_AXIS}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            cursor={{ stroke: "var(--hairline)" }}
            formatter={(value, name) => [
              name === "Weight" ? `${value} ${unit}` : value,
              name,
            ]}
          />
          <Legend
            iconType="circle"
            iconSize={6}
            wrapperStyle={{ fontSize: 11, color: "var(--muted)", paddingTop: 8 }}
          />
          {/* Retired records are quiet; the frontier is what stands today. */}
          <Scatter
            name="Retired"
            data={retired.map((record) => point(record, false))}
            fill="var(--muted)"
            shape="cross"
          />
          <Scatter
            name="Active (frontier)"
            data={active.map((record) => point(record, true))}
            fill="var(--accent)"
            shape="circle"
          />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

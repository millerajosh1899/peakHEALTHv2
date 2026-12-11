"use client";

import { DataTable, type Column } from "@/components/ui/DataTable";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import type { WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import {
  BODY_WEIGHT_MODE_OPTIONS,
  type BodyWeightMode,
  type BodyWeightPoint,
} from "../../logic/body-weight";
import { BodyWeightTrendChart } from "./BodyWeightTrendChart";

/**
 * A8 Body Weight Trend.
 *
 * The mode control picks what the dashboard shows: the weigh-ins themselves, or
 * their 7-day rolling average. The chart and the table both follow it. The
 * average is computed in `logic/body-weight.ts`, where multiple entries on one
 * day are averaged first (§7.8).
 */
export function BodyWeightPanel({
  points,
  view,
  unit,
  mode,
  onModeChange,
}: {
  points: BodyWeightPoint[];
  view: AnalyticsView;
  unit: WeightUnit;
  mode: BodyWeightMode;
  onModeChange: (mode: BodyWeightMode) => void;
}) {
  const isAverage = mode === "average";

  const columns: Array<Column<BodyWeightPoint>> = [
    { key: "day", label: "Date", render: (row) => formatDateShort(row.day) },
    {
      key: isAverage ? "average" : "weight",
      label: isAverage ? `7-day avg (${unit})` : `Weight (${unit})`,
      align: "right",
      render: (row) => formatWeight(isAverage ? row.average : row.weight, unit),
    },
    { key: "entries", label: "Entries", align: "right" },
  ];

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="text-xs font-medium text-muted">Show</legend>
        <SegmentedControl
          className="mt-1"
          options={BODY_WEIGHT_MODE_OPTIONS}
          selected={mode}
          onSelect={onModeChange}
        />
      </fieldset>

      {view === "table" ? (
        <DataTable
          columns={columns}
          rows={points}
          getRowKey={(row) => row.day}
          emptyTitle="No body weight entries"
          emptyDescription="Log your weight from the dashboard to start this trend."
        />
      ) : (
        <BodyWeightTrendChart points={points} mode={mode} unit={unit} />
      )}
    </div>
  );
}

"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import { deleteBodyWeight } from "@/features/bodyweight/repo";
import {
  EditWeightSheet,
  type EditableWeight,
} from "@/features/bodyweight/components/EditWeightSheet";
import type { WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import {
  BODY_WEIGHT_MODE_OPTIONS,
  type BodyWeightMode,
  type BodyWeightPoint,
  type WeightEntry,
} from "../../logic/body-weight";
import { BodyWeightTrendChart } from "./BodyWeightTrendChart";

/**
 * A8 Body Weight Trend.
 *
 * The mode control picks what the dashboard shows: the weigh-ins themselves, or
 * their 7-day rolling average. The chart and the table both follow it. The
 * average is computed in `logic/body-weight.ts`, where multiple entries on one
 * day are averaged first (§7.8).
 *
 * In Actual view the table lists the weigh-ins themselves, newest first, so a
 * mistyped record can be edited or deleted. An average is not a record, so the
 * Average view is read-only.
 */
export function BodyWeightPanel({
  points,
  entries,
  view,
  unit,
  mode,
  onModeChange,
}: {
  points: BodyWeightPoint[];
  entries: WeightEntry[];
  view: AnalyticsView;
  unit: WeightUnit;
  mode: BodyWeightMode;
  onModeChange: (mode: BodyWeightMode) => void;
}) {
  const isAverage = mode === "average";
  const { show } = useToast();
  const [editing, setEditing] = useState<EditableWeight | null>(null);
  const [deleting, setDeleting] = useState<EditableWeight | null>(null);

  // Newest first, so the record you want to fix is the first one you see.
  const records = [...entries].sort((a, b) => (a.measuredAt < b.measuredAt ? 1 : -1));
  const days = [...points].reverse();

  const recordColumns: Array<Column<WeightEntry>> = [
    { key: "date", label: "Date", render: (row) => formatDateShort(row.measuredAt) },
    {
      key: "weight",
      label: `Weight (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.weight, unit),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (row) => (
        <span className="flex justify-end gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Edit weigh-in on ${formatDateShort(row.measuredAt)}`}
            onClick={() => setEditing(row)}
          >
            <Pencil aria-hidden className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Delete weigh-in on ${formatDateShort(row.measuredAt)}`}
            onClick={() => setDeleting(row)}
          >
            <Trash2 aria-hidden className="h-4 w-4 text-danger" />
          </Button>
        </span>
      ),
    },
  ];

  const dayColumns: Array<Column<BodyWeightPoint>> = [
    { key: "day", label: "Date", render: (row) => formatDateShort(row.day) },
    {
      key: "average",
      label: `7-day avg (${unit})`,
      align: "right",
      render: (row) => formatWeight(row.average, unit),
    },
    { key: "entries", label: "Entries", align: "right" },
  ];

  const confirmDelete = async (target: EditableWeight) => {
    try {
      await deleteBodyWeight(target.id);
      show({ title: "Weigh-in deleted" });
    } catch (error) {
      show({
        title: "Could not delete the weigh-in",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-xs text-muted">Show</legend>
        <SegmentedControl
          className="mt-2 max-w-sm"
          options={BODY_WEIGHT_MODE_OPTIONS}
          selected={mode}
          onSelect={onModeChange}
        />
      </fieldset>

      {view === "table" ? (
        isAverage ? (
          <div className="space-y-2">
            <DataTable
              columns={dayColumns}
              rows={days}
              getRowKey={(row) => row.day}
              emptyTitle="No body weight entries"
              emptyDescription="Log your weight from the dashboard to start this trend"
            />
            <p className="text-xs text-muted">
              An average is worked out from your weigh-ins. Switch to Actual to edit or
              delete one
            </p>
          </div>
        ) : (
          <DataTable
            columns={recordColumns}
            rows={records}
            getRowKey={(row) => row.id}
            emptyTitle="No body weight entries"
            emptyDescription="Log your weight from the dashboard to start this trend"
          />
        )
      ) : (
        <BodyWeightTrendChart points={points} mode={mode} unit={unit} height={300} />
      )}

      {editing && (
        <EditWeightSheet
          key={editing.id}
          entry={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      )}

      {deleting && (
        <ConfirmSheet
          open
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          title="Delete this weigh-in?"
          message={`${formatWeight(deleting.weight, unit)} on ${formatDateShort(
            deleting.measuredAt,
          )} will be removed from the trend.`}
          confirmLabel="Delete"
          onConfirm={() => void confirmDelete(deleting)}
        />
      )}
    </div>
  );
}

"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import type { Split, SplitDay } from "@/lib/db-types";

/** One split in the list: name, active badge, day summary, activate/edit/delete. */
export function SplitRow({
  split,
  days,
  busy,
  onActivate,
  onEdit,
  onDelete,
}: {
  split: Split;
  days: SplitDay[];
  busy: boolean;
  onActivate: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex items-start gap-2 p-2">
      <div className="min-w-0 flex-1 px-1 py-1">
        <p className="flex items-center gap-2 truncate text-sm font-medium">
          {split.name}
          {split.is_active && <Chip tone="accent">Active</Chip>}
        </p>
        <p className="mt-1 text-xs text-muted">
          {days.length} day{days.length === 1 ? "" : "s"}
          {days.length > 0 &&
            `: ${days.map((day) => day.name || "Untitled").join(" · ")}`}
        </p>
      </div>

      {!split.is_active && (
        <Button size="sm" variant="outline" disabled={busy} onClick={onActivate}>
          Activate
        </Button>
      )}
      <Button size="icon" variant="ghost" aria-label={`Edit ${split.name}`} onClick={onEdit}>
        <Pencil aria-hidden className="h-4 w-4" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Delete ${split.name}`}
        onClick={onDelete}
      >
        <Trash2 aria-hidden className="h-4 w-4 text-danger" />
      </Button>
    </li>
  );
}

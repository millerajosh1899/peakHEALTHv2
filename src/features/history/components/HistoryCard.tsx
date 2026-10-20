"use client";

import Link from "next/link";
import { Check, ChevronRight, Clock, Dumbbell, Repeat, Trophy } from "lucide-react";
import { DateBlock } from "@/components/ui/DateBlock";
import { MuscleDistributionBar } from "@/components/ui/MuscleDistributionBar";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { WeightUnit } from "@/lib/db-types";
import type { HistoryEntry } from "../repo";

/**
 * §7.7 history card: date block, focus, gym, duration/volume/reps with icons, a
 * gold PR-count pill and a muscle-distribution bar. Also supports the
 * two-workout selection used by the Compare view.
 */
export function HistoryCard({
  entry,
  unit,
  muscleGroupNames,
  selectable = false,
  selected = false,
  onToggleSelected,
}: {
  entry: HistoryEntry;
  unit: WeightUnit;
  muscleGroupNames: Record<string, string>;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelected?: () => void;
}) {
  const { workout, summary, gymName } = entry;

  const body = (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold">{workout.focus_label}</p>
      <p className="mt-0.5 truncate text-xs text-muted">{gymName ?? "No gym"}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1">
          <Clock aria-hidden className="h-3.5 w-3.5" />
          <span className="sr-only">Duration </span>
          <span className="tnum">{formatDuration(workout.duration_seconds)}</span>
        </span>
        <span className="flex items-center gap-1">
          <Dumbbell aria-hidden className="h-3.5 w-3.5" />
          <span className="sr-only">Volume </span>
          <span className="tnum">{formatWeight(summary.volume, unit)}</span>
        </span>
        <span className="flex items-center gap-1">
          <Repeat aria-hidden className="h-3.5 w-3.5" />
          <span className="sr-only">Reps </span>
          <span className="tnum">{summary.reps}</span>
        </span>
      </div>

      {summary.distribution.length > 0 && (
        <MuscleDistributionBar
          className="mt-2"
          slices={summary.distribution.map((slice) => ({
            muscleGroupId: slice.muscleGroupId,
            name: muscleGroupNames[slice.muscleGroupId] ?? "Unknown",
            percent: slice.percent,
          }))}
        />
      )}
    </div>
  );

  const badges = (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {summary.prCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-pr-gold/15 px-2 py-0.5 text-xs font-medium text-pr-gold">
          <Trophy aria-hidden className="h-3 w-3" />
          {summary.prCount} PR{summary.prCount === 1 ? "" : "s"}
        </span>
      )}
      {selectable && (
        <span
          aria-hidden
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full border",
            selected ? "border-accent bg-accent" : "border-hairline",
          )}
        >
          {selected && <Check className="h-3 w-3" style={{ color: "var(--accent-fg)" }} />}
        </span>
      )}
    </div>
  );

  if (selectable) {
    return (
      <div
        className={cn(
          "card-edge flex items-center gap-3 rounded-card border bg-card p-3",
          selected ? "border-accent" : "border-hairline",
        )}
      >
        <DateBlock iso={workout.started_at} />
        <button
          type="button"
          aria-pressed={selected}
          onClick={onToggleSelected}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          {body}
          {badges}
        </button>
        <Link
          href={`/history/view/?id=${workout.id}`}
          className="shrink-0 self-center text-xs font-medium text-accent"
        >
          Open
        </Link>
      </div>
    );
  }

  return (
    <Link
      href={`/history/view/?id=${workout.id}`}
      className="card-edge flex items-center gap-3 rounded-card border border-hairline bg-card p-3 hover:border-accent"
    >
      <DateBlock iso={workout.started_at} />
      {body}
      {badges}
      <ChevronRight aria-hidden className="h-5 w-5 shrink-0 self-center text-muted" />
    </Link>
  );
}

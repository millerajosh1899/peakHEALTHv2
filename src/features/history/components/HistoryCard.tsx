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
 * §7.7 history card: date block, focus, gym, duration/volume/reps, a PR tag and
 * a muscle-distribution bar. Also supports the two-workout selection used by the
 * Compare view.
 *
 * v5: the numbers sit in one row of tabular figures with 16px line icons. A PR
 * is the only coloured thing on the card, and a selected card is a surface step
 * with a visible check, not a glow.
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
      <p className="truncate text-sm font-medium">{workout.focus_label}</p>
      <p className="mt-0.5 truncate text-xs text-muted">{gymName ?? "No gym"}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <Clock aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span className="sr-only">Duration </span>
          <span className="tnum">{formatDuration(workout.duration_seconds)}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Dumbbell aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span className="sr-only">Volume </span>
          <span className="tnum">{formatWeight(summary.volume, unit)}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Repeat aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span className="sr-only">Reps </span>
          <span className="tnum">{summary.reps}</span>
        </span>
      </div>

      {summary.distribution.length > 0 && (
        <MuscleDistributionBar
          className="mt-2.5"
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
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      {summary.prCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-tag bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-ink">
          <Trophy aria-hidden className="h-3 w-3" strokeWidth={1.5} />
          {summary.prCount} PR{summary.prCount === 1 ? "" : "s"}
        </span>
      )}
      {selectable && (
        <span
          aria-hidden
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-[4px] border",
            selected ? "border-accent bg-accent" : "border-hairline",
          )}
        >
          {selected && (
            <Check
              className="h-3 w-3"
              strokeWidth={2}
              style={{ color: "var(--on-accent)" }}
            />
          )}
        </span>
      )}
    </div>
  );

  if (selectable) {
    return (
      <div
        className={cn(
          "card-edge flex items-center gap-3 rounded-card border p-4 transition-colors duration-[120ms] ease-out-soft",
          selected ? "border-hairline bg-raised" : "border-hairline bg-card",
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
          className="shrink-0 self-center text-xs text-muted transition-colors duration-[120ms] ease-out-soft hover:text-fg"
        >
          Open
        </Link>
      </div>
    );
  }

  return (
    <Link
      href={`/history/view/?id=${workout.id}`}
      className="card-edge flex items-center gap-3 rounded-card border border-hairline bg-card p-4 transition-colors duration-[120ms] ease-out-soft hover:border-fg/20"
    >
      <DateBlock iso={workout.started_at} />
      {body}
      {badges}
      <ChevronRight
        aria-hidden
        className="h-4 w-4 shrink-0 self-center text-muted"
        strokeWidth={1.5}
      />
    </Link>
  );
}

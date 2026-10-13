"use client";

import Link from "next/link";
import { Check, Trophy } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";
import { formatDateShort, formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { WeightUnit } from "@/lib/db-types";
import type { HistoryEntry } from "../repo";

/**
 * §7.7 history card: date, focus, gym, duration, volume, reps, a PR count badge
 * and a distribution bar.
 *
 * Also supports the two-workout selection used by the Compare view.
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
  /** muscle group id -> name, for the distribution bar's accessible label. */
  muscleGroupNames: Record<string, string>;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelected?: () => void;
}) {
  const { workout, summary, gymName } = entry;

  const distributionLabel = summary.distribution
    .map(
      (slice) =>
        `${muscleGroupNames[slice.muscleGroupId] ?? "Unknown"} ${slice.percent.toFixed(0)}%`,
    )
    .join(", ");

  const body = (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold">{workout.focus_label}</p>
      <p className="mt-0.5 truncate text-xs text-muted">
        {formatDateShort(workout.started_at)}
        {gymName ? ` · ${gymName}` : ""}
      </p>

      <dl className="tnum mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted">
        <div className="flex gap-1">
          <dt className="text-muted/70">Time</dt>
          <dd>{formatDuration(workout.duration_seconds)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted/70">Vol</dt>
          <dd>{formatWeight(summary.volume, unit)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted/70">Reps</dt>
          <dd>{summary.reps}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted/70">Sets</dt>
          <dd>{summary.completedSets}</dd>
        </div>
      </dl>

      {/* §11: the segmented "ledger bar" distribution. */}
      {summary.distribution.length > 0 && (
        <div
          className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-raised"
          role="img"
          aria-label={`Muscle distribution: ${distributionLabel}`}
        >
          {summary.distribution.map((slice, index) => (
            <span
              key={slice.muscleGroupId}
              style={{
                width: `${slice.percent}%`,
                backgroundColor: `var(--chart-${(index % 6) + 1})`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );

  const badges = (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {summary.prCount > 0 && (
        <Chip tone="accent">
          <Trophy aria-hidden className="h-3 w-3" />
          {summary.prCount} PR{summary.prCount === 1 ? "" : "s"}
        </Chip>
      )}
      {selectable && (
        <span
          aria-hidden
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full border",
            selected ? "border-accent bg-accent" : "border-hairline",
          )}
        >
          {selected && (
            <Check className="h-3 w-3" style={{ color: "var(--accent-fg)" }} />
          )}
        </span>
      )}
    </div>
  );

  if (selectable) {
    return (
      <div
        className={cn(
          "card-edge flex items-start gap-3 rounded-card border bg-card p-3",
          selected ? "border-accent" : "border-hairline",
        )}
      >
        <button
          type="button"
          aria-pressed={selected}
          onClick={onToggleSelected}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
        >
          {body}
          {badges}
        </button>
        <Link
          href={`/history/view/?id=${workout.id}`}
          className="shrink-0 self-center text-xs font-medium text-accent underline"
        >
          Open
        </Link>
      </div>
    );
  }

  return (
    <Link
      href={`/history/view/?id=${workout.id}`}
      className="card-edge flex items-start gap-3 rounded-card border border-hairline bg-card p-3 hover:border-accent"
    >
      {body}
      {badges}
    </Link>
  );
}

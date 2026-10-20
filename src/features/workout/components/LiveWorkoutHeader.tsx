"use client";

import { Pause } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Button } from "@/components/ui/Button";
import type { MuscleGroup, WeightUnit, Workout } from "@/lib/db-types";
import { formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import { useNow } from "@/lib/use-now";
import { elapsedSeconds } from "../logic/timer";
import type { SetTotals } from "../logic/totals";

/**
 * §7.3 sticky header: focus, gym, a running timer, total volume, completed /
 * total sets, and a muscle distribution chip row, plus the Pause button.
 *
 * The timer is derived from stored timestamps (`elapsedSeconds`), so it stays
 * correct across an app kill. §11: the visible timer is decorative for screen
 * readers; an `aria-live` region announces at most once per minute.
 */
export function LiveWorkoutHeader({
  workout,
  gymLabel,
  totals,
  muscleGroups,
  unit,
  onPause,
  onFinish,
}: {
  workout: Workout;
  gymLabel: string;
  totals: SetTotals;
  muscleGroups: MuscleGroup[];
  unit: WeightUnit;
  onPause: () => void;
  onFinish: () => void;
}) {
  const now = useNow(1000, workout.status !== "paused");
  const elapsed = elapsedSeconds(workout, now);
  const wholeMinutes = Math.floor(elapsed / 60);

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-card/95 backdrop-blur">
      <div className="mx-auto w-full max-w-xl px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold">{workout.focus_label}</h1>
            <p className="truncate text-xs text-muted">{gymLabel}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={onPause}
              disabled={workout.status === "paused"}
            >
              <Pause aria-hidden className="h-4 w-4" />
              Pause
            </Button>
            <Button size="sm" onClick={onFinish}>
              Finish
            </Button>
          </div>
        </div>

        {/* §2: the timer is the hero — huge, centered, accent-gradient text. */}
        <div className="mt-3 flex flex-col items-center">
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Elapsed</p>
          <p className="text-accent-gradient tnum font-display text-5xl font-bold leading-tight">
            {formatDuration(elapsed)}
          </p>
        </div>

        <dl className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-card border border-hairline bg-raised p-2 text-center">
            <dt className="text-[10px] font-medium uppercase tracking-wider text-muted">Sets</dt>
            <dd className="tnum font-display text-lg font-semibold leading-tight">
              {totals.completedSets}/{totals.totalSets}
            </dd>
          </div>
          <div className="rounded-card border border-hairline bg-raised p-2 text-center">
            <dt className="text-[10px] font-medium uppercase tracking-wider text-muted">Volume</dt>
            <dd className="tnum font-display text-lg font-semibold leading-tight">
              {formatWeight(totals.volume, unit)}
            </dd>
          </div>
          <div className="rounded-card border border-hairline bg-raised p-2 text-center">
            <dt className="text-[10px] font-medium uppercase tracking-wider text-muted">Reps</dt>
            <dd className="tnum font-display text-lg font-semibold leading-tight">{totals.reps}</dd>
          </div>
        </dl>

        {muscleGroups.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {muscleGroups.map((group) => (
              <Chip key={group.id} tone="accent">
                {group.name}
              </Chip>
            ))}
          </div>
        )}

        {workout.status === "paused" && (
          <p className="mt-2 text-xs font-medium text-accent">
            Paused — the timer is frozen.
          </p>
        )}
      </div>

      {/* §11: announce elapsed time at most once per minute. */}
      <span className="sr-only" aria-live="polite">
        {workout.status === "paused"
          ? "Workout paused"
          : `${wholeMinutes} minutes elapsed`}
      </span>
    </header>
  );
}

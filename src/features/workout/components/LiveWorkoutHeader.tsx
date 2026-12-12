"use client";

import { Pause, StickyNote } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { NotesSheet } from "@/components/ui/NotesSheet";
import type { MuscleGroup, WeightUnit, Workout } from "@/lib/db-types";
import { formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import { useNow } from "@/lib/use-now";
import { elapsedSeconds } from "../logic/timer";
import type { SetTotals } from "../logic/totals";
import { RestTimerSheet } from "./RestTimer";

/**
 * §7.3 sticky header: focus, gym, a running timer, total volume, completed /
 * total sets, and a muscle chip row, plus the Pause button.
 *
 * The timer is derived from stored timestamps (`elapsedSeconds`), so it stays
 * correct across an app kill. §11: the visible timer is decorative for screen
 * readers; an `aria-live` region announces at most once per minute.
 *
 * v5: this is the moment of the app, so the timer is the largest figure on the
 * screen, set in the primary text colour with tabular figures. Nothing glows and
 * nothing is gradient.
 */
export function LiveWorkoutHeader({
  workout,
  gymLabel,
  totals,
  muscleGroups,
  unit,
  onPause,
  onFinish,
  onSaveNotes,
}: {
  workout: Workout;
  gymLabel: string;
  totals: SetTotals;
  muscleGroups: MuscleGroup[];
  unit: WeightUnit;
  onPause: () => void;
  onFinish: () => void;
  onSaveNotes: (notes: string) => void;
}) {
  const now = useNow(1000, workout.status !== "paused");
  const elapsed = elapsedSeconds(workout, now);
  const wholeMinutes = Math.floor(elapsed / 60);
  const [notesOpen, setNotesOpen] = useState(false);
  const hasNote = workout.notes.trim().length > 0;

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-card">
      <div className="mx-auto w-full max-w-[1440px] px-4 pb-3 pt-3 md:px-8">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium leading-tight">
              {workout.focus_label}
            </h1>
            <p className="mt-0.5 truncate text-xs text-muted">{gymLabel}</p>
          </div>
          <Button size="sm" className="shrink-0" onClick={onFinish}>
            Finish
          </Button>
        </div>

        {/* §2: the timer is the hero of the live screen. Plain text, tabular. The
            three tools sit beside it, so a phone keeps one readable row. */}
        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <p className="tnum text-5xl font-medium leading-none">{formatDuration(elapsed)}</p>
            <span className="hidden text-xs text-muted sm:inline">elapsed</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant={hasNote ? "secondary" : "outline"}
              size="icon"
              aria-label="Workout notes"
              onClick={() => setNotesOpen(true)}
            >
              <StickyNote aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </Button>
            <RestTimerSheet />
            <Button
              variant="outline"
              size="icon"
              aria-label="Pause"
              onClick={onPause}
              disabled={workout.status === "paused"}
            >
              <Pause aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </Button>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-3 divide-x divide-hairline rounded-card border border-hairline bg-card">
          <div className="px-3 py-2">
            <dt className="text-xs text-muted">Sets</dt>
            <dd className="tnum mt-0.5 text-base font-medium leading-tight">
              {totals.completedSets}/{totals.totalSets}
            </dd>
          </div>
          <div className="px-3 py-2">
            <dt className="text-xs text-muted">Volume</dt>
            <dd className="tnum mt-0.5 text-base font-medium leading-tight">
              {formatWeight(totals.volume, unit)}
            </dd>
          </div>
          <div className="px-3 py-2">
            <dt className="text-xs text-muted">Reps</dt>
            <dd className="tnum mt-0.5 text-base font-medium leading-tight">{totals.reps}</dd>
          </div>
        </dl>

        {muscleGroups.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {muscleGroups.map((group) => (
              <Chip key={group.id}>{group.name}</Chip>
            ))}
          </div>
        )}

        {workout.status === "paused" && (
          <p className="mt-2 text-xs font-medium text-accent-ink">
            Paused, the timer is frozen
          </p>
        )}
      </div>

      <NotesSheet
        open={notesOpen}
        onOpenChange={setNotesOpen}
        title="Workout notes"
        value={workout.notes}
        onSave={onSaveNotes}
      />

      {/* §11: announce elapsed time at most once per minute. */}
      <span className="sr-only" aria-live="polite">
        {workout.status === "paused"
          ? "Workout paused"
          : `${wholeMinutes} minutes elapsed`}
      </span>
    </header>
  );
}

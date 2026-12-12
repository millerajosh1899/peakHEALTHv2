"use client";

import Link from "next/link";
import { useActiveWorkout, elapsedSeconds } from "@/features/workout";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/dates";
import { useNow } from "@/lib/use-now";

/**
 * §6: a pill showing the elapsed time, shown whenever a workout is `active` or
 * `paused`. Tapping it opens the live workout.
 *
 * v5: the dot is still and the pill is a raised surface with a hairline. The
 * timer is the live thing, so it is set in tabular figures and the dot takes the
 * accent only while the workout runs.
 *
 * The visible timer is decorative for screen readers; an `aria-live` region
 * announces the elapsed time at most once per minute, as §11 requires.
 */
export function ActiveWorkoutPill({ className }: { className?: string }) {
  const workout = useActiveWorkout();
  // Only run the clock while a workout exists.
  const now = useNow(1000, Boolean(workout));

  if (!workout) return null;

  const elapsed = elapsedSeconds(workout, now);
  const wholeMinutes = Math.floor(elapsed / 60);
  const isPaused = workout.status === "paused";

  return (
    <Link
      href="/workout/live/"
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-control border border-hairline bg-raised px-3",
        "text-sm font-medium text-fg transition-colors duration-[120ms] ease-out-soft hover:border-accent/40",
        className,
      )}
      aria-label={`Live workout, ${workout.focus_label}, ${isPaused ? "paused" : "running"}`}
    >
      <span
        aria-hidden
        className={cn("h-1.5 w-1.5 rounded-full", isPaused ? "bg-muted" : "bg-accent")}
      />
      <span aria-hidden className="tnum font-mono text-[13px]">
        {formatDuration(elapsed)}
      </span>
      <span className="sr-only" aria-live="polite">
        {isPaused ? "Workout paused" : `${wholeMinutes} minutes elapsed`}
      </span>
    </Link>
  );
}

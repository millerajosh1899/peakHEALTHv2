"use client";

import Link from "next/link";
import { useActiveWorkout, elapsedSeconds } from "@/features/workout";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/dates";
import { useNow } from "@/lib/use-now";

/**
 * §6: a pulsing pill showing the elapsed timer, shown whenever a workout is
 * `active` or `paused`. Tapping it opens the live workout.
 *
 * §11: the pulse dot is the signature detail. The visible timer is decorative
 * for screen readers; an `aria-live` region announces the elapsed time at most
 * once per minute, as §11 requires.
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
        "inline-flex h-12 items-center gap-2 rounded-full border border-accent/40 bg-accent-soft px-3",
        "text-sm font-medium text-accent shadow-[0_0_14px_var(--accent-glow)] transition-colors hover:border-accent active:border-accent",
        className,
      )}
      aria-label={`Live workout, ${workout.focus_label}, ${isPaused ? "paused" : "running"}`}
    >
      <span aria-hidden className="relative flex h-2 w-2">
        {!isPaused && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-75" />
        )}
        <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
      </span>
      <span aria-hidden className="tnum font-mono text-sm">
        {formatDuration(elapsed)}
      </span>
      <span className="sr-only" aria-live="polite">
        {isPaused ? "Workout paused" : `${wholeMinutes} minutes elapsed`}
      </span>
    </Link>
  );
}

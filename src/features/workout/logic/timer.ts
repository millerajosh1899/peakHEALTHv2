/**
 * §7.3 — the workout timer is **derived and never ticked into storage**.
 *
 *   elapsed = (paused_at ?? now) − started_at − paused_total_seconds
 *
 * Because the value is computed from stored timestamps, it stays correct if the
 * app is closed and reopened mid-workout.
 */
import { parseIso } from "@/lib/dates";

export interface TimerInput {
  started_at: string;
  paused_at: string | null;
  paused_total_seconds: number;
}

/**
 * Elapsed seconds for a workout at a given instant.
 * Never negative, and floored so the display only ever counts whole seconds.
 */
export function elapsedSeconds(workout: TimerInput, now: Date = new Date()): number {
  const startedAt = parseIso(workout.started_at).getTime();
  const endAt = workout.paused_at ? parseIso(workout.paused_at).getTime() : now.getTime();
  const raw = (endAt - startedAt) / 1000 - workout.paused_total_seconds;
  return Math.max(0, Math.floor(raw));
}

/** True when the workout is running (not paused). */
export function isRunning(workout: TimerInput & { status?: string }): boolean {
  return !workout.paused_at;
}

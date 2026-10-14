/**
 * AD-11 streak. **Pure**: no React, no database, no clock.
 *
 * "The number of consecutive local calendar days, each with ≥1 completed
 *  workout, counted back from today. If today has no workout yet, start counting
 *  from yesterday, so the streak isn't broken until the day is over."
 */
import { localDayKey, parseDayKey, subtractDays } from "@/lib/dates";

/**
 * @param activeDays local day keys (`yyyy-MM-dd`) that each have >=1 completed workout
 * @param today today's local day key
 */
export function computeStreak(activeDays: Iterable<string>, today: string): number {
  const days = new Set(activeDays);

  // Today does not break the streak until it is over, so start from yesterday
  // when today has no workout yet.
  let cursor = parseDayKey(today);
  if (!days.has(today)) cursor = subtractDays(cursor, 1);

  let streak = 0;
  while (days.has(localDayKey(cursor))) {
    streak += 1;
    cursor = subtractDays(cursor, 1);
  }
  return streak;
}

/** Distinct local day keys for a list of workout start timestamps. */
export function activeDayKeys(
  workouts: Array<{ started_at: string }>,
  toDayKey: (iso: string) => string,
): string[] {
  return [...new Set(workouts.map((workout) => toDayKey(workout.started_at)))];
}

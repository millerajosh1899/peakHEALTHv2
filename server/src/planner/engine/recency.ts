import type { ExerciseTags, HistorySession, RecencyMap, RecencyRow } from "../types.ts";
import { daysBetween, parseDateMs, toDateOnly } from "../dates.ts";

/** Only completed sets in completed workouts count. */
function hasCompletedSet(session: HistorySession, exerciseId: string): boolean {
  const exercise = session.exercises.find((item) => item.exerciseId === exerciseId);
  return Boolean(exercise?.sets.some((set) => set.completed === true));
}

/**
 * When each exercise was last done, and how many sessions in the last 56 days.
 * Exercises without history get nulls.
 */
export function computeRecency(
  history: readonly HistorySession[],
  tags: Readonly<Record<string, ExerciseTags>>,
  today: string,
): RecencyMap {
  const state = new Map<
    string,
    { lastDate: string | null; lastMs: number; sessionsLast56d: number }
  >();

  const ensure = (exerciseId: string) => {
    let row = state.get(exerciseId);
    if (!row) {
      row = { lastDate: null, lastMs: -Infinity, sessionsLast56d: 0 };
      state.set(exerciseId, row);
    }
    return row;
  };

  for (const exerciseId of Object.keys(tags)) ensure(exerciseId);

  for (const session of history) {
    for (const exercise of session.exercises) {
      if (!exercise.sets.some((set) => set.completed === true)) continue;
      const row = ensure(exercise.exerciseId);
      const dateMs = parseDateMs(session.date);
      if (dateMs > row.lastMs) {
        row.lastMs = dateMs;
        row.lastDate = toDateOnly(session.date);
      }
      if (daysBetween(today, session.date) <= 56) {
        row.sessionsLast56d += 1;
      }
    }
  }

  const result: RecencyMap = {};
  for (const [exerciseId, row] of state) {
    const value: RecencyRow = {
      exerciseId,
      daysSinceLast: row.lastDate === null ? null : daysBetween(today, row.lastDate),
      sessionsLast56d: row.sessionsLast56d,
      lastDate: row.lastDate,
    };
    result[exerciseId] = value;
  }
  return result;
}

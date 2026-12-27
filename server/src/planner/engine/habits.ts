import type { ExerciseTags, HabitsResult, HistorySession, MovementPattern } from "../types.ts";
import { median, weekdayOf } from "../dates.ts";

/**
 * The athlete's usual training week, and the exercise pairings they do
 * back-to-back. `tags` is optional: when supplied, the result also names the
 * usual first exercise for each movement pattern.
 */
export function computeHabits(
  history: readonly HistorySession[],
  today: string,
  tags: Readonly<Record<string, ExerciseTags>> = {},
): HabitsResult {
  const weekdayCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const sessionMinutes: number[] = [];
  const exercisesPerSession: number[] = [];
  const pairingCounts = new Map<string, number>();
  const firstByPatternCounts = new Map<MovementPattern, Map<string, number>>();

  const sessions = history.map((session) => {
    const done = session.exercises
      .filter((exercise) => exercise.sets.some((set) => set.completed === true))
      .map((exercise) => exercise.exerciseId);
    return { session, done };
  });

  for (const { session, done } of sessions) {
    weekdayCounts[weekdayOf(session.date)] = (weekdayCounts[weekdayOf(session.date)] ?? 0) + 1;
    if (session.durationMinutes !== null && Number.isFinite(session.durationMinutes)) {
      sessionMinutes.push(session.durationMinutes);
    }
    if (done.length > 0) exercisesPerSession.push(done.length);

    for (let index = 0; index + 1 < done.length; index += 1) {
      const a = done[index] ?? "";
      const b = done[index + 1] ?? "";
      if (!a || !b || a === b) continue;
      const [first, second] = a < b ? [a, b] : [b, a];
      const key = `${first}\u0000${second}`;
      pairingCounts.set(key, (pairingCounts.get(key) ?? 0) + 1);
    }

    const firstKnown = done.find((exerciseId) => {
      const tag = tags[exerciseId];
      return tag !== undefined && tag.movementPattern !== "other";
    });
    if (firstKnown) {
      const pattern = tags[firstKnown]?.movementPattern;
      if (pattern && pattern !== "other") {
        const counts = firstByPatternCounts.get(pattern) ?? new Map<string, number>();
        counts.set(firstKnown, (counts.get(firstKnown) ?? 0) + 1);
        firstByPatternCounts.set(pattern, counts);
      }
    }
  }

  const usualWeekdays = Object.entries(weekdayCounts)
    .filter(([, count]) => count > 0)
    .map(([weekday, count]) => ({ weekday: Number(weekday), count }))
    .sort((a, b) => b.count - a.count || a.weekday - b.weekday)
    .map((row) => row.weekday);

  const pairings = [...pairingCounts.entries()]
    .map(([key, count]) => {
      const [exerciseA = "", exerciseB = ""] = key.split("\u0000");
      return { exerciseA, exerciseB, count };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.exerciseA.localeCompare(b.exerciseA) ||
        a.exerciseB.localeCompare(b.exerciseB),
    )
    .slice(0, 10);

  const usualFirstByPattern: Partial<Record<MovementPattern, string>> = {};
  for (const [pattern, counts] of firstByPatternCounts) {
    const best = [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0];
    if (best) usualFirstByPattern[pattern] = best[0];
  }

  return {
    weekdayCounts,
    usualWeekdays,
    medianSessionMinutes: median(sessionMinutes),
    medianExercisesPerSession: median(exercisesPerSession),
    pairings,
    usualFirstByPattern,
  };
}

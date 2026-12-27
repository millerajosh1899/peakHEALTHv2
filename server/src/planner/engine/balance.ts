import type {
  BalancePatternRow,
  BalanceResult,
  ExerciseTags,
  HistorySession,
  MovementPattern,
} from "../types.ts";
// MovementPattern is re-exported from types.ts (via vocab.ts).
import { daysBetween } from "../dates.ts";
import { MOVEMENT_PATTERNS } from "../vocab.ts";

/**
 * Working-set counts per movement pattern and primary muscle for 7, 28 and 120
 * days. A pattern is under-trained when its share of the last 28 days is below
 * the athlete's own 120-day average share.
 */
export function computeBalance(
  history: readonly HistorySession[],
  tags: Readonly<Record<string, ExerciseTags>>,
  today: string,
): BalanceResult {
  const countedPatterns: readonly MovementPattern[] = MOVEMENT_PATTERNS.filter(
    (pattern) => pattern !== "other",
  );
  const patternSets = new Map<MovementPattern, { sets7: number; sets28: number; sets120: number }>();
  const muscleSets = new Map<string, { sets7: number; sets28: number; sets120: number }>();
  for (const pattern of countedPatterns) {
    patternSets.set(pattern, { sets7: 0, sets28: 0, sets120: 0 });
  }

  for (const session of history) {
    const days = daysBetween(today, session.date);
    if (days > 120) continue;
    for (const exercise of session.exercises) {
      const tag = tags[exercise.exerciseId];
      if (!tag || tag.movementPattern === "other") continue;
      const working = exercise.sets.filter((set) => set.completed === true && set.reps > 0).length;
      if (working === 0) continue;
      const row = patternSets.get(tag.movementPattern);
      if (row) {
        if (days <= 7) row.sets7 += working;
        if (days <= 28) row.sets28 += working;
        row.sets120 += working;
      }
      for (const muscle of tag.primaryMuscles) {
        const muscleRow = muscleSets.get(muscle) ?? { sets7: 0, sets28: 0, sets120: 0 };
        if (days <= 7) muscleRow.sets7 += working;
        if (days <= 28) muscleRow.sets28 += working;
        muscleRow.sets120 += working;
        muscleSets.set(muscle, muscleRow);
      }
    }
  }

  let totalSets7 = 0;
  let totalSets28 = 0;
  let totalSets120 = 0;
  for (const row of patternSets.values()) {
    totalSets7 += row.sets7;
    totalSets28 += row.sets28;
    totalSets120 += row.sets120;
  }

  const patterns: BalancePatternRow[] = [];
  for (const pattern of countedPatterns) {
    const row = patternSets.get(pattern) ?? { sets7: 0, sets28: 0, sets120: 0 };
    const share28 = totalSets28 > 0 ? row.sets28 / totalSets28 : 0;
    const share120 = totalSets120 > 0 ? row.sets120 / totalSets120 : 0;
    const underTrained = row.sets120 > 0 && share28 < share120 - 1e-12;
    patterns.push({
      pattern,
      sets7: row.sets7,
      sets28: row.sets28,
      sets120: row.sets120,
      share28,
      share120,
      underTrained,
    });
  }

  const underTrained = patterns
    .filter((row) => row.underTrained)
    .sort((a, b) => {
      const deficit = b.share120 - b.share28 - (a.share120 - a.share28);
      if (Math.abs(deficit) > 1e-12) return deficit;
      return countedPatterns.indexOf(a.pattern) - countedPatterns.indexOf(b.pattern);
    })
    .map((row) => row.pattern);

  const muscles: Record<string, { sets7: number; sets28: number; sets120: number }> = {};
  for (const [muscle, row] of [...muscleSets.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    muscles[muscle] = row;
  }

  return { patterns, muscles, underTrained, totalSets7, totalSets28, totalSets120 };
}

/**
 * Derived workout totals (§7.3 header, AD-3). Pure: no React, no database.
 *
 * §7.8 / AD-11: "Volume: Σ(weight × reps) over completed weight sets.
 * Bodyweight exercises use the added weight. All set types are included by
 * default."
 */
import type { WorkoutSet } from "@/lib/db-types";

export interface SetTotals {
  volume: number;
  reps: number;
  completedSets: number;
  totalSets: number;
}

/** Round away floating-point noise at display precision. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Totals for a flat list of sets.
 *
 * Only **completed** sets contribute to volume and reps; the set counts include
 * every set so the header can show "8/12 sets".
 */
export function computeSetTotals(sets: WorkoutSet[]): SetTotals {
  let volume = 0;
  let reps = 0;
  let completedSets = 0;

  for (const set of sets) {
    if (!set.completed) continue;
    completedSets += 1;
    reps += set.reps;
    // Bodyweight exercises have weight 0, which contributes 0 volume — the
    // added weight is what `weight` already holds (PR-10).
    volume += set.weight * set.reps;
  }

  return {
    volume: round(volume),
    reps,
    completedSets,
    totalSets: sets.length,
  };
}

/** §8.2: an exercise is complete when it has >=1 set and every set is completed. */
export function isExerciseComplete(sets: Pick<WorkoutSet, "completed">[]): boolean {
  return sets.length > 0 && sets.every((set) => set.completed);
}

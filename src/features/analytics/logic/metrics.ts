/**
 * Small numeric helpers shared by the dashboards (§7.8). **Pure**.
 */
import { round2 } from "./flatten";

/**
 * §7.8 A1: Epley estimated 1RM, `w × (1 + r/30)`.
 *
 * Sets above 12 reps are excluded, as the brief specifies — Epley's error grows
 * quickly past that range and the numbers stop being meaningful.
 */
export function epley1rm(weight: number, reps: number): number | null {
  if (reps < 1 || reps > 12) return null;
  if (weight <= 0) return null;
  return round2(weight * (1 + reps / 30));
}

/** The heaviest single set in a group, breaking ties on reps. */
export function bestSet<T extends { weight: number; reps: number }>(
  sets: T[],
): T | undefined {
  return sets.reduce<T | undefined>((best, set) => {
    if (!best) return set;
    if (set.weight > best.weight) return set;
    if (set.weight === best.weight && set.reps > best.reps) return set;
    return best;
  }, undefined);
}

/** The best estimated 1RM in a group, ignoring sets Epley cannot score. */
export function bestE1rm(sets: Array<{ weight: number; reps: number }>): number | null {
  return sets.reduce<number | null>((best, set) => {
    const value = epley1rm(set.weight, set.reps);
    if (value === null) return best;
    return best === null || value > best ? value : best;
  }, null);
}

/** Arithmetic mean, or null for an empty list. */
export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** Sum, rounded to display precision. */
export function sum(values: number[]): number {
  return round2(values.reduce((total, value) => total + value, 0));
}

/** §7.8: `null` durations are excluded from duration metrics, never treated as 0. */
export function meanDuration(values: Array<number | null>): number | null {
  return mean(values.filter((value): value is number => value !== null));
}

/** Format a percentage share that always sums to 100 across its rows. */
export function share(value: number, total: number): number {
  return total > 0 ? round2((value / total) * 100) : 0;
}

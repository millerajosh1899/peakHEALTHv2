/**
 * A1, A3 and A4 dashboard aggregations (§7.8). **Pure**: they take the flattened
 * set facts and return plain rows, so every dashboard is testable without a
 * database.
 *
 * A2 (PR board) and A8 (body weight) read their own tables and live elsewhere;
 * A5–A7 live in `aggregations-load.ts`.
 */
import {
  localDayKey,
  localMonthKey,
  localYearKey,
  parseDayKey,
  startOfLocalMonth,
  startOfLocalYear,
  startOfWeekMonday,
} from "@/lib/dates";
import type { SetFact } from "./flatten";
import { round2 } from "./flatten";
import { bestE1rm, bestSet, share, sum } from "./metrics";

export type Grain = "week" | "month" | "year";

/** The period key a local day belongs to, for time-series grouping. */
export function periodKey(day: string, grain: Grain): string {
  const date = parseDayKey(day);
  if (grain === "week") return localDayKey(startOfWeekMonday(date));
  if (grain === "month") return localMonthKey(startOfLocalMonth(date));
  return localYearKey(startOfLocalYear(date));
}

/** Group items by a derived key, preserving insertion order of the keys. */
export function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const list = groups.get(id) ?? [];
    list.push(item);
    groups.set(id, list);
  }
  return groups;
}

// --------------------------------------------------------------------- A1

export interface ExerciseSessionRow {
  /** Local day of the session. */
  day: string;
  workoutId: string;
  gymId: string | null;
  bestWeight: number;
  bestReps: number;
  e1rm: number | null;
  volume: number;
  sets: number;
  reps: number;
}

/**
 * A1 Exercise Progress — one row per session.
 * The caller filters `facts` to a single exercise first.
 */
export function exerciseProgress(facts: SetFact[]): ExerciseSessionRow[] {
  return [...groupBy(facts, (fact) => fact.workoutId).entries()]
    .map(([workoutId, sessionFacts]) => {
      const top = bestSet(sessionFacts);
      return {
        day: sessionFacts[0].day,
        workoutId,
        gymId: sessionFacts[0].gymId,
        bestWeight: top?.weight ?? 0,
        bestReps: top?.reps ?? 0,
        e1rm: bestE1rm(sessionFacts),
        volume: sum(sessionFacts.map((fact) => fact.volume)),
        sets: sessionFacts.length,
        reps: sessionFacts.reduce((total, fact) => total + fact.reps, 0),
      };
    })
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

// --------------------------------------------------------------------- A3

export interface MuscleRow {
  muscleGroupId: string;
  sets: number;
  reps: number;
  volume: number;
  /** Share of total volume, so the rows sum to 100%. */
  percent: number;
}

/**
 * A3 Muscle Groups.
 *
 * §10 / AD-11: "a set's volume and set count are **split evenly** across the
 * exercise's muscle groups, so the distribution adds up to 100%."
 */
export function muscleBreakdown(facts: SetFact[]): MuscleRow[] {
  const volumeByMuscle = new Map<string, number>();
  const setsByMuscle = new Map<string, number>();
  const repsByMuscle = new Map<string, number>();

  for (const fact of facts) {
    const groupCount = fact.muscleIds.length;
    if (groupCount === 0) continue;

    for (const muscleId of fact.muscleIds) {
      volumeByMuscle.set(muscleId, (volumeByMuscle.get(muscleId) ?? 0) + fact.volume / groupCount);
      setsByMuscle.set(muscleId, (setsByMuscle.get(muscleId) ?? 0) + 1 / groupCount);
      repsByMuscle.set(muscleId, (repsByMuscle.get(muscleId) ?? 0) + fact.reps / groupCount);
    }
  }

  const totalVolume = [...volumeByMuscle.values()].reduce((total, value) => total + value, 0);

  return [...volumeByMuscle.entries()]
    .map(([muscleGroupId, volume]) => ({
      muscleGroupId,
      sets: round2(setsByMuscle.get(muscleGroupId) ?? 0),
      reps: round2(repsByMuscle.get(muscleGroupId) ?? 0),
      volume: round2(volume),
      percent: share(volume, totalVolume),
    }))
    .sort((a, b) => b.volume - a.volume);
}

/** A3's stacked bar: volume per muscle per period. */
export function muscleByPeriod(
  facts: SetFact[],
  grain: Grain,
): Array<{ period: string; muscleGroupId: string; volume: number }> {
  const rows: Array<{ period: string; muscleGroupId: string; volume: number }> = [];

  for (const [period, periodFacts] of groupBy(facts, (fact) => periodKey(fact.day, grain))) {
    for (const row of muscleBreakdown(periodFacts)) {
      rows.push({ period, muscleGroupId: row.muscleGroupId, volume: row.volume });
    }
  }

  return rows.sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
}

// --------------------------------------------------------------------- A4

export interface WorkoutMetricRow {
  workoutId: string;
  day: string;
  volume: number;
  sets: number;
  reps: number;
}

/**
 * A4 Workout Metrics — one row per workout.
 *
 * Durations come from the workout rows rather than from sets, so the caller
 * joins them via a duration map.
 */
export function workoutMetrics(facts: SetFact[]): WorkoutMetricRow[] {
  return [...groupBy(facts, (fact) => fact.workoutId).entries()]
    .map(([workoutId, workoutFacts]) => ({
      workoutId,
      day: workoutFacts[0].day,
      volume: sum(workoutFacts.map((fact) => fact.volume)),
      sets: workoutFacts.length,
      reps: workoutFacts.reduce((total, fact) => total + fact.reps, 0),
    }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/**
 * Workout summarisation and month grouping (§7.7). **Pure**.
 *
 * The history card needs date, focus, gym, duration, volume, reps, a PR count
 * badge and a distribution bar — all derived from the workout's sets.
 */
import type { PlateConfig, WorkoutSet } from "@/lib/db-types";
import { localMonthKey } from "@/lib/dates";
import { computeSetTotals, type SetTotals } from "@/features/workout/logic/totals";

export interface MuscleSlice {
  muscleGroupId: string;
  volume: number;
  /** Share of total volume, 0-100. */
  percent: number;
}

export interface WorkoutSummary extends SetTotals {
  exerciseCount: number;
  prCount: number;
  distribution: MuscleSlice[];
}

/**
 * §10: "a set's volume and set count are split **evenly** across the exercise's
 * muscle groups, so the distribution adds up to 100%."
 *
 * An exercise with no muscle groups contributes nothing to the distribution —
 * there is no group to attribute it to.
 */
export function muscleDistribution(
  sets: Array<{ set: Pick<WorkoutSet, "completed" | "weight" | "reps">; muscleGroupIds: string[] }>,
): MuscleSlice[] {
  const volumeByGroup = new Map<string, number>();

  for (const { set, muscleGroupIds } of sets) {
    if (!set.completed || muscleGroupIds.length === 0) continue;
    const share = (set.weight * set.reps) / muscleGroupIds.length;
    for (const groupId of muscleGroupIds) {
      volumeByGroup.set(groupId, (volumeByGroup.get(groupId) ?? 0) + share);
    }
  }

  const total = [...volumeByGroup.values()].reduce((sum, value) => sum + value, 0);

  return [...volumeByGroup.entries()]
    .map(([muscleGroupId, volume]) => ({
      muscleGroupId,
      volume: Math.round(volume * 100) / 100,
      percent: total > 0 ? (volume / total) * 100 : 0,
    }))
    .sort((a, b) => b.volume - a.volume);
}

/** Everything a history card or overview header needs. */
export function summarizeWorkout({
  sets,
  exerciseCount,
  prCount,
  muscleGroupIdsByExercise,
}: {
  sets: Array<{ set: WorkoutSet; exerciseId: string }>;
  exerciseCount: number;
  prCount: number;
  muscleGroupIdsByExercise: Map<string, string[]>;
}): WorkoutSummary {
  const totals = computeSetTotals(sets.map((entry) => entry.set));

  const distribution = muscleDistribution(
    sets.map((entry) => ({
      set: entry.set,
      muscleGroupIds: muscleGroupIdsByExercise.get(entry.exerciseId) ?? [],
    })),
  );

  return { ...totals, exerciseCount, prCount, distribution };
}

export interface MonthGroup<T> {
  /** `yyyy-MM`, the sort key. */
  monthKey: string;
  workouts: T[];
}

/**
 * Group workouts by **local** calendar month, newest month first.
 *
 * AD-8: months are calendar concepts, so they are computed in the device's time
 * zone rather than from the UTC timestamp.
 */
export function groupByMonth<T extends { started_at: string }>(workouts: T[]): MonthGroup<T>[] {
  const groups = new Map<string, T[]>();

  for (const workout of workouts) {
    const key = localMonthKey(workout.started_at);
    const list = groups.get(key) ?? [];
    list.push(workout);
    groups.set(key, list);
  }

  return [...groups.entries()]
    .map(([monthKey, list]) => ({
      monthKey,
      // Reverse chronological within the month (§7.7).
      workouts: [...list].sort((a, b) => (a.started_at < b.started_at ? 1 : -1)),
    }))
    .sort((a, b) => (a.monthKey < b.monthKey ? 1 : -1));
}

/** The plate config stored on a set, if any. Kept for the edit view's typing. */
export type { PlateConfig };

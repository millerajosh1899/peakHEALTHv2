/**
 * A5, A6 and A7 dashboard aggregations (§7.8). **Pure**.
 */
import type { SetFact } from "./flatten";
import { round2 } from "./flatten";
import { meanDuration, sum } from "./metrics";
import { groupBy, periodKey, type Grain } from "./aggregations";

// --------------------------------------------------------------------- A5

export interface TrainingLoadRow {
  period: string;
  workouts: number;
  volume: number;
  reps: number;
  sets: number;
  /** Mean of the workouts that recorded a duration; null when none did (§7.8). */
  avgDuration: number | null;
}

/**
 * A5 Training Load Trends.
 *
 * §7.8: "workouts with `duration_seconds = null` are excluded from duration
 * metrics and shown as '—'", which is why `avgDuration` averages a filtered list
 * rather than treating null as zero.
 */
export function trainingLoad(
  facts: SetFact[],
  grain: Grain,
  durationsByWorkout: Map<string, number | null>,
): TrainingLoadRow[] {
  return [...groupBy(facts, (fact) => periodKey(fact.day, grain)).entries()]
    .map(([period, periodFacts]) => {
      const workoutIds = [...new Set(periodFacts.map((fact) => fact.workoutId))];
      return {
        period,
        workouts: workoutIds.length,
        volume: sum(periodFacts.map((fact) => fact.volume)),
        reps: periodFacts.reduce((total, fact) => total + fact.reps, 0),
        sets: periodFacts.length,
        avgDuration: meanDuration(workoutIds.map((id) => durationsByWorkout.get(id) ?? null)),
      };
    })
    .sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
}

// --------------------------------------------------------------------- A6

export interface EquipmentRow {
  equipmentId: string | null;
  sessions: number;
  sets: number;
  volume: number;
}

/** A6 Equipment Usage. `equipmentId === null` means no equipment was recorded. */
export function equipmentUsage(facts: SetFact[]): EquipmentRow[] {
  const NONE = "__none__";

  return [...groupBy(facts, (fact) => fact.equipmentId ?? NONE).entries()]
    .map(([key, groupFacts]) => ({
      equipmentId: key === NONE ? null : key,
      sessions: new Set(groupFacts.map((fact) => fact.workoutId)).size,
      sets: groupFacts.length,
      volume: sum(groupFacts.map((fact) => fact.volume)),
    }))
    .sort((a, b) => b.volume - a.volume);
}

// --------------------------------------------------------------------- A7

export interface CardioRow {
  period: string;
  exerciseId: string;
  /** Total seconds across the period. */
  duration: number;
  distance: number;
  /** Distance units per second, which the UI formats. */
  avgSpeed: number | null;
}

/** A7 Cardio. The caller filters `facts` to cardio sets first. */
export function cardioByPeriod(facts: SetFact[], grain: Grain): CardioRow[] {
  const rows: CardioRow[] = [];

  for (const [period, periodFacts] of groupBy(facts, (fact) => periodKey(fact.day, grain))) {
    for (const [exerciseId, exerciseFacts] of groupBy(periodFacts, (fact) => fact.exerciseId)) {
      const durations = exerciseFacts
        .map((fact) => fact.durationSeconds)
        .filter((value): value is number => value !== null);
      const distances = exerciseFacts
        .map((fact) => fact.distance)
        .filter((value): value is number => value !== null);

      const totalDuration = durations.reduce((total, value) => total + value, 0);
      const totalDistance = sum(distances);

      rows.push({
        period,
        exerciseId,
        duration: totalDuration,
        distance: totalDistance,
        avgSpeed:
          totalDuration > 0 && distances.length > 0
            ? round2(totalDistance / totalDuration)
            : null,
      });
    }
  }

  return rows.sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
}

/** A duration map keyed by workout id, for A4 and A5. */
export function durationMap(
  workouts: Array<{ id: string; duration_seconds: number | null }>,
): Map<string, number | null> {
  return new Map(workouts.map((workout) => [workout.id, workout.duration_seconds]));
}

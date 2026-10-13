/**
 * `flattenSets` — the one denormalized fact source every analytics dashboard is
 * built on (§7.8). **Pure**: no React, no database.
 *
 * "All aggregations are pure functions in `/src/features/analytics/logic`, built
 *  on one shared `flattenSets(workouts, filters)` that returns denormalized set
 *  facts `{date, workoutId, gymId, splitDayId, exerciseId, type, equipmentId,
 *  muscleIds, setTypeId, weight, reps, volume, duration, distance}`."
 *
 * Filtering happens here rather than in each dashboard, so "analytics over 10k
 * sets renders in < 300 ms" is one memoized pass instead of eight.
 */
import type {
  Exercise,
  ExerciseType,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import { localDayKey } from "@/lib/dates";

/** Everything the flattener needs, as plain data. */
export interface AnalyticsSnapshot {
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
  exercises: Exercise[];
}

/** One denormalized set fact (§7.8). */
export interface SetFact {
  setId: string;
  /** Local calendar day of the workout, `yyyy-MM-dd` (AD-8). */
  day: string;
  /** ISO UTC start of the workout. */
  date: string;
  workoutId: string;
  gymId: string | null;
  splitDayId: string | null;
  exerciseId: string;
  exerciseType: ExerciseType;
  equipmentId: string | null;
  muscleIds: string[];
  setTypeId: string;
  weight: number;
  reps: number;
  /** Σ(weight × reps) for this set; bodyweight sets contribute 0 (AD-11). */
  volume: number;
  durationSeconds: number | null;
  distance: number | null;
}

/**
 * The filters shared by every dashboard (§7.8).
 *
 * Each dashboard shows only the filters that apply to it, but they all resolve
 * to this shape so `flattenSets` stays a single function.
 */
export interface AnalyticsFilters {
  /** Inclusive local day, `yyyy-MM-dd`. */
  from: string | null;
  /** Inclusive local day, `yyyy-MM-dd`. */
  to: string | null;
  gymId: string | null;
  splitDayId: string | null;
  exerciseId: string | null;
  muscleGroupId: string | null;
  equipmentId: string | null;
  setTypeId: string | null;
}

export const EMPTY_ANALYTICS_FILTERS: AnalyticsFilters = {
  from: null,
  to: null,
  gymId: null,
  splitDayId: null,
  exerciseId: null,
  muscleGroupId: null,
  equipmentId: null,
  setTypeId: null,
};

/** Round away floating-point noise at display precision. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Flatten completed workouts into set facts, applying the filters.
 *
 * Only **completed** workouts and **completed** sets are included: every
 * dashboard describes training that actually happened. §7.8's rule that
 * "workouts with `duration_seconds = null` are excluded from duration metrics"
 * is applied by the aggregations, which receive the raw `durationSeconds`.
 */
export function flattenSets(
  snapshot: AnalyticsSnapshot,
  filters: AnalyticsFilters = EMPTY_ANALYTICS_FILTERS,
): SetFact[] {
  const exerciseById = new Map(snapshot.exercises.map((exercise) => [exercise.id, exercise]));

  const liveWorkouts = new Map(
    snapshot.workouts
      .filter((workout) => workout.deleted_at === null && workout.status === "completed")
      .map((workout) => [workout.id, workout]),
  );

  const linkById = new Map<string, WorkoutExercise>();
  for (const link of snapshot.workoutExercises) {
    if (link.deleted_at !== null) continue;
    if (!liveWorkouts.has(link.workout_id)) continue;
    linkById.set(link.id, link);
  }

  const facts: SetFact[] = [];

  for (const set of snapshot.sets) {
    if (set.deleted_at !== null || !set.completed) continue;

    const link = linkById.get(set.workout_exercise_id);
    if (!link) continue;
    const workout = liveWorkouts.get(link.workout_id);
    if (!workout) continue;
    const exercise = exerciseById.get(link.exercise_id);
    if (!exercise) continue;

    const day = localDayKey(workout.started_at);

    // ---- filters, AND-combined
    if (filters.from && day < filters.from) continue;
    if (filters.to && day > filters.to) continue;
    if (filters.gymId && workout.gym_id !== filters.gymId) continue;
    if (filters.splitDayId && workout.split_day_id !== filters.splitDayId) continue;
    if (filters.exerciseId && exercise.id !== filters.exerciseId) continue;
    if (filters.setTypeId && set.set_type_id !== filters.setTypeId) continue;
    if (filters.equipmentId && exercise.equipment_id !== filters.equipmentId) continue;
    if (filters.muscleGroupId && !exercise.muscle_group_ids.includes(filters.muscleGroupId)) {
      continue;
    }

    facts.push({
      setId: set.id,
      day,
      date: workout.started_at,
      workoutId: workout.id,
      gymId: workout.gym_id,
      splitDayId: workout.split_day_id,
      exerciseId: exercise.id,
      exerciseType: exercise.type,
      equipmentId: exercise.equipment_id,
      muscleIds: exercise.muscle_group_ids,
      setTypeId: set.set_type_id,
      weight: set.weight,
      reps: set.reps,
      volume: round2(set.weight * set.reps),
      durationSeconds: set.duration_seconds,
      distance: set.distance,
    });
  }

  // Chronological, which every time-series aggregation relies on.
  return facts.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

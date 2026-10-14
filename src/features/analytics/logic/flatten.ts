/**
 * The one denormalized fact source every analytics dashboard is built on (§7.8).
 *
 * **Pure**: no React, no database.
 *
 * "All aggregations are pure functions in `/src/features/analytics/logic`, built
 *  on one shared `flattenSets(workouts, filters)` that returns denormalized set
 *  facts `{date, workoutId, gymId, splitDayId, exerciseId, type, equipmentId,
 *  muscleIds, setTypeId, weight, reps, volume, duration, distance}`."
 *
 * Filtering happens here rather than in each dashboard, so "analytics over 10k
 * sets renders in < 300 ms" is one memoized pass instead of eight.
 *
 * Performance notes, all measured against the real 8,296-set backup:
 *
 * - The indexes are cached per snapshot (see `derivedCache`), so the eight
 *   sections share one pass of map-building instead of eight.
 * - The local day key is computed **per workout** (182) rather than per set
 *   (8,296) — see `dayByWorkout`.
 * - A collapsed section passes `NO_FACTS` and does no work at all; only open
 *   sections flatten.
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

/**
 * A shared empty result, so a **collapsed** dashboard allocates nothing.
 *
 * Gating `flattenSets` is enough to make a closed section free: the aggregations
 * downstream are linear in the number of facts, so running them over an empty
 * array costs nothing measurable. Read-only by convention — every consumer maps
 * or filters into a new array rather than mutating this one.
 */
export const NO_FACTS: SetFact[] = [];

/** Round away floating-point noise at display precision. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The lookups `flattenSets` needs, derived from a snapshot. */
interface DerivedIndex {
  exerciseById: Map<string, Exercise>;
  workoutById: Map<string, Workout>;
  /** Local day key per workout — computed once per workout, not once per set. */
  dayByWorkout: Map<string, string>;
  linkById: Map<string, WorkoutExercise>;
}

/**
 * Indexes are cached per snapshot object.
 *
 * `AnalyticsContent` renders eight sections, each of which calls `flattenSets`
 * with its own filters. Without this cache every call rebuilt the same three maps
 * (228 exercises, 1,993 links, 182 workouts) and recomputed the day key for all
 * 8,296 sets. A `WeakMap` keyed on the snapshot means the indexes are rebuilt only
 * when `useLiveQuery` hands back a genuinely new snapshot, and the entry is
 * collectable as soon as the old one is dropped.
 */
const derivedCache = new WeakMap<AnalyticsSnapshot, DerivedIndex>();

function deriveIndex(snapshot: AnalyticsSnapshot): DerivedIndex {
  const cached = derivedCache.get(snapshot);
  if (cached) return cached;

  const exerciseById = new Map(snapshot.exercises.map((exercise) => [exercise.id, exercise]));

  const workoutById = new Map<string, Workout>();
  const dayByWorkout = new Map<string, string>();

  for (const workout of snapshot.workouts) {
    if (workout.deleted_at !== null || workout.status !== "completed") continue;
    workoutById.set(workout.id, workout);
    dayByWorkout.set(workout.id, localDayKey(workout.started_at));
  }

  const linkById = new Map<string, WorkoutExercise>();
  for (const link of snapshot.workoutExercises) {
    if (link.deleted_at !== null) continue;
    if (!workoutById.has(link.workout_id)) continue;
    linkById.set(link.id, link);
  }

  const index = { exerciseById, workoutById, dayByWorkout, linkById };
  derivedCache.set(snapshot, index);
  return index;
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
  const { exerciseById, workoutById, dayByWorkout, linkById } = deriveIndex(snapshot);

  const facts: SetFact[] = [];

  for (const set of snapshot.sets) {
    if (set.deleted_at !== null || !set.completed) continue;

    const link = linkById.get(set.workout_exercise_id);
    if (!link) continue;
    const workout = workoutById.get(link.workout_id);
    if (!workout) continue;
    const exercise = exerciseById.get(link.exercise_id);
    if (!exercise) continue;

    const day = dayByWorkout.get(workout.id) as string;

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

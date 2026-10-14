/**
 * Shared builders for the analytics tests. Not a `.test.ts` file, so Vitest does
 * not collect it as a suite.
 */
import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import type { AnalyticsSnapshot, SetFact } from "./flatten";

/** Noon **local**, so day grouping is timezone-independent. */
export function localNoon(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12, 0, 0).toISOString();
}

const BASE = {
  user_id: "local",
  created_at: localNoon(2026, 3, 1),
  updated_at: localNoon(2026, 3, 1),
  deleted_at: null, deleted: 0,
};

export function workout(overrides: Partial<Workout> = {}): Workout {
  return {
    ...BASE,
    id: "w1",
    title: "Push - 3/4",
    status: "completed",
    started_at: localNoon(2026, 3, 4),
    ended_at: localNoon(2026, 3, 4),
    paused_at: null,
    paused_total_seconds: 0,
    duration_seconds: 3600,
    gym_id: "gym-a",
    gym_other: null,
    split_day_id: "day-push",
    focus_label: "Push",
    notes: "",
    ...overrides,
  } as Workout;
}

export function link(overrides: Partial<WorkoutExercise> = {}): WorkoutExercise {
  return {
    ...BASE,
    id: "we1",
    workout_id: "w1",
    exercise_id: "ex-bench",
    position: 0,
    notes: "",
    ...overrides,
  } as WorkoutExercise;
}

export function set(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    ...BASE,
    id: "s1",
    workout_exercise_id: "we1",
    position: 0,
    set_type_id: "working",
    weight: 100,
    reps: 5,
    duration_seconds: null,
    distance: null,
    speed: null,
    completed: true,
    completed_at: localNoon(2026, 3, 4),
    plate_config: null,
    ...overrides,
  } as WorkoutSet;
}

export function exercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    ...BASE,
    id: "ex-bench",
    name: "Bench Press",
    type: "weight",
    equipment_id: "eq-barbell",
    muscle_group_ids: ["mg-chest"],
    notes: "",
    plate_calc_enabled: false,
    bar_weight: 45,
    plate_mode: "per_side",
    ...overrides,
  } as Exercise;
}

export function snapshot(overrides: Partial<AnalyticsSnapshot> = {}): AnalyticsSnapshot {
  return {
    workouts: [workout()],
    workoutExercises: [link()],
    sets: [set()],
    exercises: [exercise()],
    ...overrides,
  };
}

/** A set fact with sensible defaults, for the aggregation tests. */
export function fact(overrides: Partial<SetFact> = {}): SetFact {
  return {
    setId: "s1",
    day: "2026-03-04",
    date: localNoon(2026, 3, 4),
    workoutId: "w1",
    gymId: "gym-a",
    splitDayId: "day-push",
    exerciseId: "ex-bench",
    exerciseType: "weight",
    equipmentId: "eq-barbell",
    muscleIds: ["mg-chest"],
    setTypeId: "working",
    weight: 100,
    reps: 5,
    volume: 500,
    durationSeconds: null,
    distance: null,
    ...overrides,
  };
}

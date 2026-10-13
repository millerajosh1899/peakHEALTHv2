/**
 * Builders for the PR rebuild integration tests. Not a `.test.ts` file.
 */
import { db } from "@/lib/db";
import type { Exercise, Gym, Workout, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import { nowIso } from "@/lib/dates";
import { newRow } from "@/lib/row";

/** A completed workout at a given date and gym. */
export async function addWorkout(options: {
  startedAt: string;
  gymId: string | null;
  gymOther?: string | null;
}): Promise<Workout> {
  const workout: Workout = {
    ...newRow(),
    title: "Push",
    status: "completed",
    started_at: options.startedAt,
    ended_at: options.startedAt,
    paused_at: null,
    paused_total_seconds: 0,
    duration_seconds: 3600,
    gym_id: options.gymId,
    gym_other: options.gymOther ?? null,
    split_day_id: null,
    focus_label: "Push",
    notes: "",
  } as Workout;
  await db.workouts.put(workout);
  return workout;
}

export async function addExercise(name = "Bench Press"): Promise<Exercise> {
  const exercise: Exercise = {
    ...newRow(),
    name,
    type: "weight",
    equipment_id: null,
    muscle_group_ids: [],
    notes: "",
    plate_calc_enabled: false,
    bar_weight: 45,
    plate_mode: "per_side",
  } as Exercise;
  await db.exercises.put(exercise);
  return exercise;
}

export async function addGym(name: string): Promise<Gym> {
  const gym = { ...newRow(), name } as Gym;
  await db.gyms.put(gym);
  return gym;
}

/** Link an exercise into a workout and add one set to it. */
export async function addSet(options: {
  workoutId: string;
  exerciseId: string;
  weight: number;
  reps: number;
  setTypeId: string;
  completed?: boolean;
  position?: number;
}): Promise<{ link: WorkoutExercise; set: WorkoutSet }> {
  const link: WorkoutExercise = {
    ...newRow(),
    workout_id: options.workoutId,
    exercise_id: options.exerciseId,
    position: 0,
    notes: "",
  } as WorkoutExercise;
  await db.workout_exercises.put(link);

  const set: WorkoutSet = {
    ...newRow(),
    workout_exercise_id: link.id,
    position: options.position ?? 0,
    set_type_id: options.setTypeId,
    weight: options.weight,
    reps: options.reps,
    duration_seconds: null,
    distance: null,
    speed: null,
    completed: options.completed ?? true,
    completed_at: nowIso(),
    plate_config: null,
  } as WorkoutSet;
  await db.sets.put(set);

  return { link, set };
}

/** Active records for one exercise and scope, heaviest first. */
export async function board(exerciseId: string, scope: string) {
  const records = await db.pr_records
    .filter(
      (record) =>
        record.exercise_id === exerciseId &&
        record.scope === scope &&
        record.retired_at === null,
    )
    .toArray();
  return records.sort((a, b) => b.weight - a.weight || b.reps - a.reps);
}

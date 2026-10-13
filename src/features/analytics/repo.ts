/**
 * Loads the plain-data snapshot every analytics dashboard runs on (AD-4).
 *
 * The snapshot is deliberately raw: all filtering and arithmetic happens in the
 * pure functions, so a dashboard can be reasoned about (and tested) without a
 * database.
 */
import { db } from "@/lib/db";
import type { AnalyticsSnapshot } from "./logic/flatten";

export async function loadAnalyticsSnapshot(): Promise<AnalyticsSnapshot> {
  const [workouts, workoutExercises, sets, exercises] = await Promise.all([
    db.workouts.filter((row) => row.deleted_at === null).toArray(),
    db.workout_exercises.filter((row) => row.deleted_at === null).toArray(),
    db.sets.filter((row) => row.deleted_at === null).toArray(),
    // Archived exercises are included on purpose: history must keep rendering.
    db.exercises.toArray(),
  ]);

  return { workouts, workoutExercises, sets, exercises };
}

/** Workout ids that recorded a duration, for A4/A5's duration metrics. */
export async function loadDurationMap(): Promise<Map<string, number | null>> {
  const workouts = await db.workouts
    .filter((row) => row.deleted_at === null && row.status === "completed")
    .toArray();
  return new Map(workouts.map((workout) => [workout.id, workout.duration_seconds]));
}

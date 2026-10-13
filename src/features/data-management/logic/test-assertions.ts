/**
 * Shared assertions for the import-plan tests. Not a `.test.ts` file.
 */
import { expect } from "vitest";
import type { ImportPlan } from "./types";

/**
 * Assert a plan is internally consistent and fully linked.
 *
 * The most valuable check here is referential integrity: a dangling
 * `workout_id` or `set_type_id` would import silently and only surface as a blank
 * screen weeks later.
 */
export function expectPlanIsCoherent(plan: ImportPlan): void {
  const workoutIds = new Set(plan.workouts.map((workout) => workout.id));
  const linkIds = new Set(plan.workoutExercises.map((link) => link.id));
  const exerciseIds = new Set(plan.exercises.map((exercise) => exercise.id));
  const setTypeIds = new Set(plan.setTypes.map((type) => type.id));
  const gymIds = new Set(plan.gyms.map((gym) => gym.id));

  for (const link of plan.workoutExercises) {
    expect(workoutIds.has(link.workout_id), `link ${link.id} has no workout`).toBe(true);
    expect(exerciseIds.has(link.exercise_id), `link ${link.id} has no exercise`).toBe(true);
  }

  for (const set of plan.sets) {
    expect(linkIds.has(set.workout_exercise_id), `set ${set.id} has no link`).toBe(true);
    expect(setTypeIds.has(set.set_type_id), `set ${set.id} has no set type`).toBe(true);
    expect(Number.isFinite(set.weight)).toBe(true);
    expect(Number.isFinite(set.reps)).toBe(true);
  }

  for (const workout of plan.workouts) {
    if (workout.gym_id) {
      expect(gymIds.has(workout.gym_id), `workout ${workout.id} has an unknown gym`).toBe(true);
    }
    expect(workout.focus_label.length).toBeGreaterThan(0);
    expect(Number.isNaN(Date.parse(workout.started_at))).toBe(false);
  }

  // Duplicate ids would make Dexie silently overwrite rows during bulkPut.
  expect(new Set(plan.exercises.map((row) => row.id)).size).toBe(plan.exercises.length);
  expect(new Set(plan.workouts.map((row) => row.id)).size).toBe(plan.workouts.length);
  expect(new Set(plan.sets.map((row) => row.id)).size).toBe(plan.sets.length);
  expect(new Set(plan.workoutExercises.map((row) => row.id)).size).toBe(
    plan.workoutExercises.length,
  );
}

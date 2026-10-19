import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { newRow } from "@/lib/row";
import { loadPrefillCandidates } from "./prefill-loader";

/** Create an exercise and a workout (with one link and one set per weight). */
async function addWorkout(
  exerciseId: string,
  startedAt: string,
  status: "completed" | "active",
  weights: number[],
): Promise<string> {
  const workout = {
    ...newRow(),
    title: "Session",
    status,
    started_at: startedAt,
    ended_at: null,
    paused_at: null,
    paused_total_seconds: 0,
    duration_seconds: 3600,
    gym_id: null,
    gym_other: null,
    split_day_id: null,
    focus_label: "Custom",
    notes: "",
  };
  await db.workouts.put(workout);

  const link = {
    ...newRow(),
    workout_id: workout.id,
    exercise_id: exerciseId,
    position: 0,
    superset_id: null,
    notes: "",
  };
  await db.workout_exercises.put(link);

  const setType = (await db.set_types.toArray()).find((type) => type.counts_for_prs);
  expect(setType).toBeDefined();
  for (let position = 0; position < weights.length; position++) {
    await db.sets.put({
      ...newRow(),
      workout_exercise_id: link.id,
      position,
      set_type_id: setType?.id ?? "",
      weight: weights[position],
      reps: 5,
      duration_seconds: null,
      distance: null,
      speed: null,
      completed: true,
      completed_at: null,
      plate_config: null,
    });
  }

  return workout.id;
}

async function addExercise(): Promise<string> {
  const exercise = {
    ...newRow(),
    name: "Bench Press",
    type: "weight" as const,
    equipment_id: null,
    muscle_group_ids: [],
    notes: "",
    plate_calc_enabled: false,
    bar_weight: 45,
    plate_mode: "per_side" as const,
  };
  await db.exercises.put(exercise);
  return exercise.id;
}

describe("loadPrefillCandidates (AD-11)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("returns sets from completed workouts only", async () => {
    const exerciseId = await addExercise();
    await addWorkout(exerciseId, "2026-01-01T12:00:00.000Z", "completed", [100]);
    await addWorkout(exerciseId, "2026-03-01T12:00:00.000Z", "completed", [200]);
    await addWorkout(exerciseId, "2026-04-01T12:00:00.000Z", "active", [300]);

    const candidates = await loadPrefillCandidates(exerciseId);

    // The active workout's 300 is excluded; only completed history counts.
    expect(candidates.map((candidate) => candidate.weight).sort((a, b) => a - b)).toEqual([
      100, 200,
    ]);
  });

  it("excludes the given workout id", async () => {
    const exerciseId = await addExercise();
    await addWorkout(exerciseId, "2026-01-01T12:00:00.000Z", "completed", [150]);
    const excludedId = await addWorkout(exerciseId, "2026-02-01T12:00:00.000Z", "completed", [180]);

    const candidates = await loadPrefillCandidates(exerciseId, { excludeWorkoutId: excludedId });

    expect(candidates.map((candidate) => candidate.weight)).toEqual([150]);
  });

  it("returns nothing for an exercise with no completed history", async () => {
    const exerciseId = await addExercise();
    await addWorkout(exerciseId, "2026-01-01T12:00:00.000Z", "active", [200]);

    expect(await loadPrefillCandidates(exerciseId)).toEqual([]);
  });
});

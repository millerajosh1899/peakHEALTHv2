import { beforeEach, describe, expect, it } from "vitest";
import { isQualifyingSet } from "@/features/prs/logic/buildBoard";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import type { Exercise } from "@/lib/db-types";
import { computeSetTotals, isExerciseComplete } from "./logic/totals";
import { startWorkoutFromPlan } from "./planStart";
import { listSetsForWorkout, listWorkoutExercises, setSetCompleted } from "./sets-repo";

/**
 * P4.4: a planned set is a normal set that starts uncompleted. These tests prove
 * the brief's rule — planned-but-not-done sets never count — through the real
 * consumers (totals, PR eligibility, exercise completion).
 */
async function seedExercise(name: string, muscleGroupId: string | null): Promise<Exercise> {
  const timestamp = new Date().toISOString();
  const row: Exercise = {
    id: `ex-${name.toLowerCase().replace(/\s+/g, "-")}`,
    user_id: "local",
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    deleted: 0,
    name,
    type: "weight",
    equipment_id: null,
    muscle_group_ids: muscleGroupId ? [muscleGroupId] : [],
    notes: "",
    plate_calc_enabled: true,
    bar_weight: 45,
    plate_mode: "per_side",
  };
  await db.exercises.put(row);
  return row;
}

describe("starting a workout from a plan", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("creates the workout, its exercises and uncompleted planned sets", async () => {
    const chest = await db.muscle_groups.toCollection().first();
    const bench = await seedExercise("Bench Press", chest?.id ?? null);
    const fly = await seedExercise("Cable Fly", chest?.id ?? null);

    const workout = await startWorkoutFromPlan({
      planId: "plan-1",
      title: "Push day",
      gymId: null,
      gymOther: null,
      splitDayId: null,
      exercises: [
        {
          exerciseId: bench.id,
          supersetKey: null,
          sets: [
            { weight: 135, reps: 8, targetRepsMin: 8, targetRepsMax: 10 },
            { weight: 135, reps: 8, targetRepsMin: 8, targetRepsMax: 10 },
          ],
        },
        {
          exerciseId: fly.id,
          supersetKey: "block-1",
          sets: [{ weight: 0, reps: 12, targetRepsMin: 12, targetRepsMax: 15 }],
        },
      ],
    });

    expect(workout.plan_id).toBe("plan-1");
    expect(workout.status).toBe("active");
    expect(workout.focus_label).toBe("Push day");

    const links = await listWorkoutExercises(workout.id);
    expect(links.map((link) => link.exercise_id)).toEqual([bench.id, fly.id]);
    expect(links[0].superset_id).toBeNull();

    const sets = await listSetsForWorkout(workout.id);
    expect(sets).toHaveLength(3);
    expect(sets[0]).toMatchObject({
      weight: 135,
      reps: 8,
      completed: false,
      completed_at: null,
      target_reps_min: 8,
      target_reps_max: 10,
    });
    // A planned set is a working set, never a warm-up.
    const workingType = (await db.set_types.toArray()).find(
      (type) => type.name === "Working Set",
    );
    expect(workingType?.counts_for_prs).toBe(true);
    expect(sets.every((set) => set.set_type_id === workingType?.id)).toBe(true);
  });

  it("groups only real supersets", async () => {
    const chest = await db.muscle_groups.toCollection().first();
    const bench = await seedExercise("Bench Press", chest?.id ?? null);
    const fly = await seedExercise("Cable Fly", chest?.id ?? null);

    const workout = await startWorkoutFromPlan({
      planId: "plan-2",
      title: "Superset day",
      gymId: null,
      gymOther: null,
      splitDayId: null,
      exercises: [
        {
          exerciseId: bench.id,
          supersetKey: "block-0",
          sets: [{ weight: 100, reps: 10, targetRepsMin: 10, targetRepsMax: 12 }],
        },
        {
          exerciseId: fly.id,
          supersetKey: "block-0",
          sets: [{ weight: 30, reps: 12, targetRepsMin: 12, targetRepsMax: 15 }],
        },
      ],
    });

    const links = await listWorkoutExercises(workout.id);
    expect(links[0].superset_id).not.toBeNull();
    expect(links[0].superset_id).toBe(links[1].superset_id);
  });

  it("keeps planned-but-not-done sets out of totals, PRs and completion", async () => {
    const chest = await db.muscle_groups.toCollection().first();
    const bench = await seedExercise("Bench Press", chest?.id ?? null);

    const workout = await startWorkoutFromPlan({
      planId: "plan-3",
      title: "Push day",
      gymId: null,
      gymOther: null,
      splitDayId: null,
      exercises: [
        {
          exerciseId: bench.id,
          supersetKey: null,
          sets: [
            { weight: 135, reps: 8, targetRepsMin: 8, targetRepsMax: 10 },
            { weight: 135, reps: 8, targetRepsMin: 8, targetRepsMax: 10 },
          ],
        },
      ],
    });

    const planned = await listSetsForWorkout(workout.id);
    const totals = computeSetTotals(planned);

    expect(totals).toEqual({ volume: 0, reps: 0, completedSets: 0, totalSets: 2 });
    expect(isExerciseComplete(planned)).toBe(false);
    expect(
      planned.every((set) =>
        !isQualifyingSet({
          completed: set.completed,
          reps: set.reps,
          exerciseType: "weight",
          countsForPrs: true,
        }),
      ),
    ).toBe(true);

    // Ticking one set makes exactly that set count.
    await setSetCompleted(planned[0].id, true);
    const after = computeSetTotals(await listSetsForWorkout(workout.id));
    expect(after.volume).toBe(135 * 8);
    expect(after.completedSets).toBe(1);
    expect(isExerciseComplete(await listSetsForWorkout(workout.id))).toBe(false);
  });

  it("refuses to plan a second workout while one is active", async () => {
    const chest = await db.muscle_groups.toCollection().first();
    const bench = await seedExercise("Bench Press", chest?.id ?? null);
    const input = {
      planId: "plan-4",
      title: "Push day",
      gymId: null,
      gymOther: null,
      splitDayId: null,
      exercises: [
        {
          exerciseId: bench.id,
          supersetKey: null,
          sets: [{ weight: 100, reps: 5, targetRepsMin: 5, targetRepsMax: 5 }],
        },
      ],
    };

    await startWorkoutFromPlan(input);
    await expect(startWorkoutFromPlan(input)).rejects.toThrow(/already in progress/i);
  });
});

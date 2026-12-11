import { beforeEach, describe, expect, it } from "vitest";
import type { Exercise } from "@/lib/db-types";
import { db } from "@/lib/db";
import { newRow } from "@/lib/row";
import { ensureSeeded } from "@/lib/seed";
import { startWorkout } from "./repo";
import {
  completeSuperset,
  createSuperset,
  listSets,
  listWorkoutExercises,
  moveSupersetMember,
  removeWorkoutExercise,
} from "./sets-repo";

function exercise(name: string): Exercise {
  return {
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
}

describe("supersets (§7.3, D-27)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("groups the exercises and seeds `rounds` Super Set rows each, with no warm-up", async () => {
    const bench = await db.exercises.put(exercise("Bench Press"));
    const row = await db.exercises.put(exercise("Barbell Row"));
    const workout = await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });

    const links = await createSuperset({ workoutId: workout.id, exerciseIds: [bench, row], rounds: 3 });

    expect(links).toHaveLength(2);
    expect(links[0].superset_id).not.toBeNull();
    expect(links[0].superset_id).toBe(links[1].superset_id);

    const superSetType = (await db.set_types.toArray()).find((type) => type.name === "Super Set");
    expect(superSetType).toBeDefined();

    for (const link of links) {
      const sets = await listSets(link.id);
      expect(sets).toHaveLength(3);
      expect(sets.every((set) => set.set_type_id === superSetType?.id)).toBe(true);
    }
  });

  it("fills every set with the setup weight and reps", async () => {
    const bench = await db.exercises.put(exercise("Bench Press"));
    const row = await db.exercises.put(exercise("Barbell Row"));
    const workout = await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });

    const links = await createSuperset({
      workoutId: workout.id,
      exerciseIds: [bench, row],
      rounds: 2,
      weight: 135,
      reps: 8,
    });

    for (const link of links) {
      const sets = await listSets(link.id);
      expect(sets).toHaveLength(2);
      expect(sets.every((set) => set.weight === 135 && set.reps === 8)).toBe(true);
    }
  });

  it("reorders members by swapping their positions", async () => {
    const a = await db.exercises.put(exercise("A"));
    const b = await db.exercises.put(exercise("B"));
    const c = await db.exercises.put(exercise("C"));
    const workout = await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });
    const links = await createSuperset({ workoutId: workout.id, exerciseIds: [a, b, c], rounds: 1 });

    await moveSupersetMember(links[1].id, -1);

    const members = (await listWorkoutExercises(workout.id)).filter(
      (link) => link.superset_id === links[0].superset_id,
    );
    expect(members.map((link) => link.exercise_id)).toEqual([b, a, c]);
  });

  it("completes every remaining set in the superset", async () => {
    const a = await db.exercises.put(exercise("A"));
    const b = await db.exercises.put(exercise("B"));
    const workout = await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });
    const links = await createSuperset({ workoutId: workout.id, exerciseIds: [a, b], rounds: 2 });

    await completeSuperset(links[0].superset_id as string);

    for (const link of links) {
      const sets = await listSets(link.id);
      expect(sets.every((set) => set.completed)).toBe(true);
      expect(sets.every((set) => set.completed_at !== null)).toBe(true);
    }
  });

  it("dissolves the superset when a member is removed", async () => {
    const a = await db.exercises.put(exercise("A"));
    const b = await db.exercises.put(exercise("B"));
    const workout = await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });
    const links = await createSuperset({ workoutId: workout.id, exerciseIds: [a, b], rounds: 1 });

    await removeWorkoutExercise(links[0].id);

    const remaining = await listWorkoutExercises(workout.id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].superset_id).toBeNull();
  });
});

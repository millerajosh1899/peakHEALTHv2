import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { planImport } from "./logic/plan-import";
import type { ImportPlan } from "./logic/types";
import { applyPlan, readExistingRows } from "./repo";

const SAMPLE_V1_JSON = join(
  process.cwd(),
  "docs/samples",
  "peakhealth_backup_2026-10-12.json",
);

const text = readFileSync(SAMPLE_V1_JSON, "utf8");

/**
 * Every reference a plan makes must resolve to a row the same plan writes.
 *
 * This is the invariant that makes `replace` safe. `applyPlan` clears the tables
 * before writing, so a plan that references a row it does not contain loses that
 * row while leaving the reference behind. The v1 mappers resolve entities by
 * *name* and adopt a stored row's id when one matches, which is exactly how a
 * plan can end up referencing something it does not carry.
 */
function expectPlanIsSelfContained(plan: ImportPlan): void {
  const ids = (rows: Array<{ id: string }>) => new Set(rows.map((row) => row.id));

  const gyms = ids(plan.gyms);
  const equipment = ids(plan.equipment);
  const muscleGroups = ids(plan.muscleGroups);
  const setTypes = ids(plan.setTypes);
  const exercises = ids(plan.exercises);
  const splits = ids(plan.splits);
  const splitDays = ids(plan.splitDays);
  const workouts = ids(plan.workouts);
  const links = ids(plan.workoutExercises);

  for (const workout of plan.workouts) {
    if (workout.gym_id) expect(gyms.has(workout.gym_id)).toBe(true);
    if (workout.split_day_id) expect(splitDays.has(workout.split_day_id)).toBe(true);
  }

  for (const exercise of plan.exercises) {
    if (exercise.equipment_id) expect(equipment.has(exercise.equipment_id)).toBe(true);
    for (const id of exercise.muscle_group_ids) expect(muscleGroups.has(id)).toBe(true);
  }

  for (const day of plan.splitDays) {
    expect(splits.has(day.split_id)).toBe(true);
    for (const id of day.muscle_group_ids) expect(muscleGroups.has(id)).toBe(true);
  }

  for (const link of plan.workoutExercises) {
    expect(workouts.has(link.workout_id)).toBe(true);
    expect(exercises.has(link.exercise_id)).toBe(true);
  }

  for (const set of plan.sets) {
    expect(links.has(set.workout_exercise_id)).toBe(true);
    expect(setTypes.has(set.set_type_id)).toBe(true);
  }
}

describe("replace import (§10.3)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    // Seeded names (Working Set, Back, Barbell, …) collide with the legacy file's,
    // which is what tempts a mapper into reusing a stored row.
    await ensureSeeded();
  });

  it("builds a self-contained plan even when stored rows share names", async () => {
    const result = planImport(text, await readExistingRows(), "replace");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expectPlanIsSelfContained(result.plan);

    // The seeded "Working Set" must not have been reused-and-omitted.
    expect(result.plan.setTypes.length).toBeGreaterThan(0);
    expect(result.plan.gyms.length).toBeGreaterThan(0);
  });

  it("leaves no reference dangling after applying, and is idempotent", async () => {
    const first = planImport(text, await readExistingRows(), "replace");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await applyPlan(first.plan, "replace");

    const afterFirst = {
      gyms: await db.gyms.count(),
      muscleGroups: await db.muscle_groups.count(),
      equipment: await db.equipment.count(),
      setTypes: await db.set_types.count(),
      exercises: await db.exercises.count(),
      workouts: await db.workouts.count(),
      links: await db.workout_exercises.count(),
      sets: await db.sets.count(),
    };

    // The bug: these were 0 and 1 because the plan reused rows it then deleted.
    expect(afterFirst.setTypes).toBeGreaterThan(0);
    expect(afterFirst.gyms).toBeGreaterThan(0);
    expect(afterFirst.muscleGroups).toBeGreaterThan(0);
    expect(afterFirst.equipment).toBeGreaterThan(0);

    // Every set still points at a rep type that exists.
    const setTypeIds = new Set((await db.set_types.toArray()).map((row) => row.id));
    for (const set of await db.sets.toArray()) {
      expect(setTypeIds.has(set.set_type_id)).toBe(true);
    }

    // Every workout still points at a gym that exists.
    const gymIds = new Set((await db.gyms.toArray()).map((row) => row.id));
    for (const workout of await db.workouts.toArray()) {
      if (workout.gym_id) expect(gymIds.has(workout.gym_id)).toBe(true);
    }

    // Replacing again with the same file changes nothing.
    const second = planImport(text, await readExistingRows(), "replace");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    await applyPlan(second.plan, "replace");

    expect({
      gyms: await db.gyms.count(),
      muscleGroups: await db.muscle_groups.count(),
      equipment: await db.equipment.count(),
      setTypes: await db.set_types.count(),
      exercises: await db.exercises.count(),
      workouts: await db.workouts.count(),
      links: await db.workout_exercises.count(),
      sets: await db.sets.count(),
    }).toEqual(afterFirst);
  }, 120_000);

  it("still reuses stored rows in merge mode, so a re-import does not duplicate", async () => {
    const first = planImport(text, await readExistingRows(), "merge");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await applyPlan(first.plan, "merge");

    const afterFirst = {
      gyms: await db.gyms.count(),
      muscleGroups: await db.muscle_groups.count(),
      equipment: await db.equipment.count(),
      setTypes: await db.set_types.count(),
      exercises: await db.exercises.count(),
      workouts: await db.workouts.count(),
      links: await db.workout_exercises.count(),
      sets: await db.sets.count(),
    };

    const second = planImport(text, await readExistingRows(), "merge");
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    // Merge reuses stored rows by name, so nothing new is created for them.
    expect(second.plan.setTypes).toHaveLength(0);
    expect(second.plan.exercises).toHaveLength(0);
    expect(second.plan.gyms).toHaveLength(0);

    // History is matched on (local day, title). Without this the workouts would be
    // overwritten in place but their links and sets rebuilt with fresh ids, which
    // silently doubled the entire history on every merge import.
    expect(second.plan.workouts).toHaveLength(0);
    expect(second.plan.sets).toHaveLength(0);
    expect(second.plan.workoutExercises).toHaveLength(0);

    await applyPlan(second.plan, "merge");

    expect({
      gyms: await db.gyms.count(),
      muscleGroups: await db.muscle_groups.count(),
      equipment: await db.equipment.count(),
      setTypes: await db.set_types.count(),
      exercises: await db.exercises.count(),
      workouts: await db.workouts.count(),
      links: await db.workout_exercises.count(),
      sets: await db.sets.count(),
    }).toEqual(afterFirst);
  }, 120_000);
});

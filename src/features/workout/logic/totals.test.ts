import { describe, expect, it } from "vitest";
import type { WorkoutSet } from "@/lib/db-types";
import { computeSetTotals, isExerciseComplete } from "./totals";

function set(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: "set-1",
    user_id: "local",
    created_at: "2026-03-04T18:00:00.000Z",
    updated_at: "2026-03-04T18:00:00.000Z",
    deleted_at: null, deleted: 0,
    workout_exercise_id: "we-1",
    position: 0,
    set_type_id: "working",
    weight: 135,
    reps: 5,
    duration_seconds: null,
    distance: null,
    speed: null,
    completed: true,
    completed_at: "2026-03-04T18:01:00.000Z",
    plate_config: null,
    ...overrides,
  };
}

describe("computeSetTotals (§7.8 volume definition)", () => {
  it("sums weight x reps over completed sets", () => {
    const totals = computeSetTotals([
      set({ weight: 135, reps: 5 }),
      set({ id: "set-2", weight: 135, reps: 5 }),
      set({ id: "set-3", weight: 135, reps: 8 }),
    ]);
    expect(totals.volume).toBe(135 * 5 + 135 * 5 + 135 * 8);
    expect(totals.reps).toBe(18);
    expect(totals.completedSets).toBe(3);
    expect(totals.totalSets).toBe(3);
  });

  it("excludes incomplete sets from volume and reps but counts them in totalSets", () => {
    const totals = computeSetTotals([
      set({ weight: 135, reps: 5, completed: true }),
      set({ id: "set-2", weight: 225, reps: 5, completed: false }),
    ]);
    expect(totals.volume).toBe(675);
    expect(totals.reps).toBe(5);
    expect(totals.completedSets).toBe(1);
    expect(totals.totalSets).toBe(2);
  });

  it("counts bodyweight sets at zero volume but still counts reps", () => {
    const totals = computeSetTotals([set({ weight: 0, reps: 12 })]);
    expect(totals.volume).toBe(0);
    expect(totals.reps).toBe(12);
    expect(totals.completedSets).toBe(1);
  });

  it("includes every set type by default, including warm-ups", () => {
    const totals = computeSetTotals([
      set({ set_type_id: "warmup", weight: 45, reps: 10 }),
      set({ id: "set-2", set_type_id: "working", weight: 135, reps: 5 }),
    ]);
    expect(totals.volume).toBe(45 * 10 + 135 * 5);
    expect(totals.reps).toBe(15);
  });

  it("returns zeroes for an empty list", () => {
    expect(computeSetTotals([])).toEqual({
      volume: 0,
      reps: 0,
      completedSets: 0,
      totalSets: 0,
    });
  });

  it("avoids floating-point drift with fractional weights", () => {
    const totals = computeSetTotals([
      set({ weight: 2.5, reps: 3 }),
      set({ id: "set-2", weight: 2.5, reps: 3 }),
    ]);
    expect(totals.volume).toBe(15);
  });
});

describe("isExerciseComplete (§8.2)", () => {
  it("is false with no sets", () => {
    expect(isExerciseComplete([])).toBe(false);
  });

  it("is false when any set is incomplete", () => {
    expect(isExerciseComplete([{ completed: true }, { completed: false }])).toBe(false);
  });

  it("is true when every set is complete", () => {
    expect(isExerciseComplete([{ completed: true }, { completed: true }])).toBe(true);
  });
});

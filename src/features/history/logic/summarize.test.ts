import { describe, expect, it } from "vitest";
import type { WorkoutSet } from "@/lib/db-types";
import { groupByMonth, muscleDistribution, summarizeWorkout } from "./summarize";

/** Noon **local** on a date, so month/day grouping is timezone-independent. */
function localNoon(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12, 0, 0).toISOString();
}

function set(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: "s1",
    user_id: "local",
    created_at: localNoon(2026, 3, 4),
    updated_at: localNoon(2026, 3, 4),
    deleted_at: null, deleted: 0,
    workout_exercise_id: "we-1",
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
  };
}

describe("muscleDistribution (§10)", () => {
  it("splits a set's volume evenly across its muscle groups", () => {
    // 500 volume across 2 groups -> 250 each.
    const slices = muscleDistribution([
      { set: set({ weight: 100, reps: 5 }), muscleGroupIds: ["chest", "triceps"] },
    ]);
    expect(slices).toHaveLength(2);
    expect(slices.every((slice) => slice.volume === 250)).toBe(true);
    expect(slices.every((slice) => slice.percent === 50)).toBe(true);
  });

  it("adds up to 100% across all groups", () => {
    const slices = muscleDistribution([
      { set: set({ weight: 100, reps: 5 }), muscleGroupIds: ["chest"] },
      { set: set({ weight: 100, reps: 5 }), muscleGroupIds: ["back"] },
      { set: set({ weight: 100, reps: 5 }), muscleGroupIds: ["chest", "triceps"] },
    ]);
    const total = slices.reduce((sum, slice) => sum + slice.percent, 0);
    expect(total).toBeCloseTo(100, 6);
  });

  it("excludes incomplete sets", () => {
    const slices = muscleDistribution([
      { set: set({ completed: false }), muscleGroupIds: ["chest"] },
    ]);
    expect(slices).toEqual([]);
  });

  it("contributes nothing for an exercise with no muscle groups", () => {
    expect(muscleDistribution([{ set: set(), muscleGroupIds: [] }])).toEqual([]);
  });

  it("sorts the biggest share first", () => {
    const slices = muscleDistribution([
      { set: set({ weight: 50, reps: 5 }), muscleGroupIds: ["back"] },
      { set: set({ weight: 100, reps: 5 }), muscleGroupIds: ["chest"] },
    ]);
    expect(slices.map((slice) => slice.muscleGroupId)).toEqual(["chest", "back"]);
  });

  it("returns an empty distribution for no sets", () => {
    expect(muscleDistribution([])).toEqual([]);
  });
});

describe("summarizeWorkout", () => {
  it("combines totals, exercise count, PR count and distribution", () => {
    const muscleGroupIdsByExercise = new Map<string, string[]>([
      ["ex-bench", ["chest"]],
      ["ex-row", ["back"]],
    ]);

    const summary = summarizeWorkout({
      sets: [
        { set: set({ weight: 100, reps: 5 }), exerciseId: "ex-bench" },
        { set: set({ id: "s2", weight: 80, reps: 5 }), exerciseId: "ex-row" },
        { set: set({ id: "s3", weight: 200, reps: 5, completed: false }), exerciseId: "ex-bench" },
      ],
      exerciseCount: 2,
      prCount: 1,
      muscleGroupIdsByExercise,
    });

    expect(summary.volume).toBe(100 * 5 + 80 * 5);
    expect(summary.reps).toBe(10);
    expect(summary.completedSets).toBe(2);
    expect(summary.totalSets).toBe(3);
    expect(summary.exerciseCount).toBe(2);
    expect(summary.prCount).toBe(1);
    expect(summary.distribution.map((slice) => slice.muscleGroupId).sort()).toEqual([
      "back",
      "chest",
    ]);
  });

  it("handles a workout with no sets", () => {
    const summary = summarizeWorkout({
      sets: [],
      exerciseCount: 0,
      prCount: 0,
      muscleGroupIdsByExercise: new Map(),
    });
    expect(summary.volume).toBe(0);
    expect(summary.distribution).toEqual([]);
  });
});

describe("groupByMonth (§7.7)", () => {
  const march1 = { id: "m1", started_at: localNoon(2026, 3, 1) };
  const march20 = { id: "m2", started_at: localNoon(2026, 3, 20) };
  const feb14 = { id: "f1", started_at: localNoon(2026, 2, 14) };

  it("groups by local calendar month", () => {
    const groups = groupByMonth([march1, feb14, march20]);
    expect(groups.map((group) => group.monthKey)).toEqual(["2026-03", "2026-02"]);
    expect(groups[0].workouts).toHaveLength(2);
    expect(groups[1].workouts).toHaveLength(1);
  });

  it("puts the newest month first", () => {
    const groups = groupByMonth([feb14, march1]);
    expect(groups[0].monthKey).toBe("2026-03");
  });

  it("orders workouts newest-first within a month", () => {
    const groups = groupByMonth([march1, march20]);
    expect(groups[0].workouts.map((workout) => workout.id)).toEqual(["m2", "m1"]);
  });

  it("returns an empty list for no workouts", () => {
    expect(groupByMonth([])).toEqual([]);
  });

  it("separates the same month across different years", () => {
    const groups = groupByMonth([
      { id: "y1", started_at: localNoon(2025, 3, 5) },
      { id: "y2", started_at: localNoon(2026, 3, 5) },
    ]);
    expect(groups.map((group) => group.monthKey)).toEqual(["2026-03", "2025-03"]);
  });
});

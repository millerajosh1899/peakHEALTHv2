import { describe, expect, it } from "vitest";
import {
  exerciseProgress,
  muscleBreakdown,
  muscleByPeriod,
  periodKey,
  workoutMetrics,
} from "./aggregations";
import { fact } from "./test-fixtures";

describe("periodKey (A3/A5/A7 grain)", () => {
  it("buckets by ISO week starting Monday", () => {
    // 2026-03-04 is a Wednesday; that week starts Monday 2026-03-02.
    expect(periodKey("2026-03-04", "week")).toBe("2026-03-02");
    expect(periodKey("2026-03-02", "week")).toBe("2026-03-02");
    // Sunday 2026-03-08 still belongs to the week starting 03-02.
    expect(periodKey("2026-03-08", "week")).toBe("2026-03-02");
    expect(periodKey("2026-03-09", "week")).toBe("2026-03-09");
  });

  it("buckets by month and year", () => {
    expect(periodKey("2026-03-04", "month")).toBe("2026-03");
    expect(periodKey("2026-03-04", "year")).toBe("2026");
  });
});

describe("exerciseProgress (A1)", () => {
  it("produces one row per session with best set, e1RM, volume, sets and reps", () => {
    const rows = exerciseProgress([
      fact({ setId: "a", workoutId: "w1", weight: 100, reps: 5, volume: 500 }),
      fact({ setId: "b", workoutId: "w1", weight: 110, reps: 3, volume: 330 }),
      fact({ setId: "c", workoutId: "w2", day: "2026-03-11", weight: 115, reps: 5, volume: 575 }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      workoutId: "w1",
      bestWeight: 110,
      bestReps: 3,
      volume: 830,
      sets: 2,
      reps: 8,
    });
    expect(rows[1]).toMatchObject({ workoutId: "w2", bestWeight: 115, volume: 575 });
  });

  it("sorts sessions chronologically", () => {
    const rows = exerciseProgress([
      fact({ workoutId: "later", day: "2026-03-11" }),
      fact({ workoutId: "earlier", day: "2026-03-04" }),
    ]);
    expect(rows.map((row) => row.workoutId)).toEqual(["earlier", "later"]);
  });

  it("computes an Epley e1RM from the best scoreable set", () => {
    const rows = exerciseProgress([fact({ weight: 100, reps: 5, volume: 500 })]);
    expect(rows[0].e1rm).toBe(116.67);
  });

  it("returns an empty list for no facts", () => {
    expect(exerciseProgress([])).toEqual([]);
  });
});

describe("muscleBreakdown (A3, §10)", () => {
  it("splits a set's volume and count evenly across its muscle groups", () => {
    const rows = muscleBreakdown([fact({ volume: 500, muscleIds: ["mg-chest", "mg-triceps"] })]);

    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.volume === 250)).toBe(true);
    // Half a set credited to each group.
    expect(rows.every((row) => row.sets === 0.5)).toBe(true);
    expect(rows.every((row) => row.percent === 50)).toBe(true);
  });

  it("makes the percentages add up to 100", () => {
    const rows = muscleBreakdown([
      fact({ volume: 500, muscleIds: ["mg-chest"] }),
      fact({ volume: 500, muscleIds: ["mg-back"] }),
      fact({ volume: 500, muscleIds: ["mg-chest", "mg-triceps"] }),
    ]);
    expect(rows.reduce((total, row) => total + row.percent, 0)).toBeCloseTo(100, 6);
  });

  it("skips sets whose exercise has no muscle groups", () => {
    expect(muscleBreakdown([fact({ muscleIds: [] })])).toEqual([]);
  });

  it("sorts the biggest share first", () => {
    const rows = muscleBreakdown([
      fact({ volume: 100, muscleIds: ["mg-back"] }),
      fact({ volume: 500, muscleIds: ["mg-chest"] }),
    ]);
    expect(rows.map((row) => row.muscleGroupId)).toEqual(["mg-chest", "mg-back"]);
  });
});

describe("muscleByPeriod (A3 stacked bar)", () => {
  it("combines volume for the same muscle within one period", () => {
    const rows = muscleByPeriod(
      [
        fact({ day: "2026-03-04", volume: 500, muscleIds: ["mg-chest"] }),
        fact({ day: "2026-03-11", volume: 300, muscleIds: ["mg-chest"] }),
      ],
      "month",
    );

    // One row per (period, muscle): the two March sessions are summed.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ period: "2026-03", muscleGroupId: "mg-chest", volume: 800 });
  });

  it("emits one row per muscle per period, chronologically", () => {
    const rows = muscleByPeriod(
      [
        fact({ day: "2026-04-04", volume: 100, muscleIds: ["mg-chest"] }),
        fact({ day: "2026-03-04", volume: 500, muscleIds: ["mg-chest", "mg-triceps"] }),
      ],
      "month",
    );

    expect(rows.map((row) => `${row.period}:${row.muscleGroupId}`)).toEqual([
      "2026-03:mg-chest",
      "2026-03:mg-triceps",
      "2026-04:mg-chest",
    ]);
    // March's 500 is split evenly across the two groups.
    expect(rows[0].volume).toBe(250);
    expect(rows[1].volume).toBe(250);
  });
});

describe("workoutMetrics (A4)", () => {
  it("aggregates per workout", () => {
    const rows = workoutMetrics([
      fact({ setId: "a", workoutId: "w1", volume: 500, reps: 5 }),
      fact({ setId: "b", workoutId: "w1", volume: 500, reps: 5 }),
      fact({ setId: "c", workoutId: "w2", day: "2026-03-11", volume: 300, reps: 10 }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ workoutId: "w1", volume: 1000, sets: 2, reps: 10 });
  });
});

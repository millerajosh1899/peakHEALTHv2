import { describe, expect, it } from "vitest";
import { cardioByPeriod, equipmentUsage, trainingLoad } from "./aggregations-load";
import { fact } from "./test-fixtures";

const durations = new Map<string, number | null>([
  ["w1", 3600],
  ["w2", null],
  ["w3", 1800],
]);

describe("trainingLoad (A5)", () => {
  it("counts workouts, volume, reps and sets per period", () => {
    const rows = trainingLoad(
      [
        fact({ workoutId: "w1", day: "2026-03-04", volume: 500 }),
        fact({ setId: "b", workoutId: "w2", day: "2026-03-05", volume: 300 }),
      ],
      "month",
      durations,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ period: "2026-03", workouts: 2, volume: 800, sets: 2 });
  });

  it("excludes workouts with a null duration from the average (§7.8)", () => {
    const rows = trainingLoad(
      [
        fact({ workoutId: "w1", day: "2026-03-04" }),
        fact({ setId: "b", workoutId: "w2", day: "2026-03-05" }),
      ],
      "month",
      durations,
    );
    // w1 (3600) counts, w2 (null) does not -> the average is 3600, not 1800.
    expect(rows[0].avgDuration).toBe(3600);
  });

  it("reports a null average when no workout recorded a duration", () => {
    const rows = trainingLoad([fact({ workoutId: "w2", day: "2026-03-05" })], "month", durations);
    expect(rows[0].avgDuration).toBeNull();
  });

  it("buckets by week and year grain", () => {
    expect(trainingLoad([fact({ day: "2026-03-04" })], "week", durations)[0].period).toBe(
      "2026-03-02",
    );
    expect(trainingLoad([fact({ day: "2026-03-04" })], "year", durations)[0].period).toBe(
      "2026",
    );
  });

  it("sorts periods chronologically", () => {
    const rows = trainingLoad(
      [
        fact({ workoutId: "b", day: "2026-04-04" }),
        fact({ workoutId: "a", day: "2026-03-04" }),
      ],
      "month",
      durations,
    );
    expect(rows.map((row) => row.period)).toEqual(["2026-03", "2026-04"]);
  });
});

describe("equipmentUsage (A6)", () => {
  it("counts distinct sessions, sets and volume per equipment", () => {
    const rows = equipmentUsage([
      fact({ setId: "a", workoutId: "w1", equipmentId: "eq-barbell", volume: 500 }),
      fact({ setId: "b", workoutId: "w1", equipmentId: "eq-barbell", volume: 500 }),
      fact({ setId: "c", workoutId: "w2", equipmentId: "eq-cable", volume: 200 }),
    ]);

    expect(rows.find((row) => row.equipmentId === "eq-barbell")).toMatchObject({
      sessions: 1,
      sets: 2,
      volume: 1000,
    });
    expect(rows.find((row) => row.equipmentId === "eq-cable")).toMatchObject({
      sessions: 1,
      sets: 1,
      volume: 200,
    });
  });

  it("buckets sets with no equipment separately", () => {
    expect(equipmentUsage([fact({ equipmentId: null })])[0].equipmentId).toBeNull();
  });

  it("sorts by volume descending", () => {
    const rows = equipmentUsage([
      fact({ setId: "a", equipmentId: "eq-cable", volume: 100 }),
      fact({ setId: "b", equipmentId: "eq-barbell", volume: 900 }),
    ]);
    expect(rows.map((row) => row.equipmentId)).toEqual(["eq-barbell", "eq-cable"]);
  });
});

describe("cardioByPeriod (A7)", () => {
  it("sums duration and distance and derives average speed", () => {
    const rows = cardioByPeriod(
      [
        fact({ setId: "a", durationSeconds: 600, distance: 2000, volume: 0 }),
        fact({ setId: "b", durationSeconds: 600, distance: 2200, volume: 0 }),
      ],
      "month",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].duration).toBe(1200);
    expect(rows[0].distance).toBe(4200);
    // 4200 units over 1200 seconds
    expect(rows[0].avgSpeed).toBe(3.5);
  });

  it("reports a null average speed when there is no distance", () => {
    expect(cardioByPeriod([fact({ durationSeconds: 600, distance: null })], "month")[0].avgSpeed).toBeNull();
  });

  it("reports a null average speed when there is no duration", () => {
    expect(cardioByPeriod([fact({ durationSeconds: null, distance: 2000 })], "month")[0].avgSpeed).toBeNull();
  });

  it("separates rows per exercise", () => {
    const rows = cardioByPeriod(
      [
        fact({ setId: "a", exerciseId: "ex-run", durationSeconds: 600, distance: 2000 }),
        fact({ setId: "b", exerciseId: "ex-bike", durationSeconds: 900, distance: 5000 }),
      ],
      "month",
    );
    expect(rows.map((row) => row.exerciseId).sort()).toEqual(["ex-bike", "ex-run"]);
  });
});

import { describe, expect, it } from "vitest";
import { EMPTY_ANALYTICS_FILTERS, flattenSets } from "./flatten";
import { bestE1rm, bestSet, epley1rm } from "./metrics";
import { exercise, link, localNoon, set, snapshot, workout } from "./test-fixtures";

describe("flattenSets (§7.8)", () => {
  it("produces one fact per completed set with denormalized fields", () => {
    const facts = flattenSets(snapshot());

    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      setId: "s1",
      day: "2026-03-04",
      workoutId: "w1",
      gymId: "gym-a",
      splitDayId: "day-push",
      exerciseId: "ex-bench",
      exerciseType: "weight",
      equipmentId: "eq-barbell",
      muscleIds: ["mg-chest"],
      setTypeId: "working",
      weight: 100,
      reps: 5,
      volume: 500,
    });
  });

  it("computes volume as weight x reps", () => {
    const facts = flattenSets(snapshot({ sets: [set({ weight: 102.5, reps: 4 })] }));
    expect(facts[0].volume).toBe(410);
  });

  it("excludes incomplete sets", () => {
    expect(flattenSets(snapshot({ sets: [set({ completed: false })] }))).toEqual([]);
  });

  it("excludes non-completed workouts", () => {
    expect(
      flattenSets(snapshot({ workouts: [workout({ status: "active", duration_seconds: null })] })),
    ).toEqual([]);
  });

  it("excludes soft-deleted rows", () => {
    expect(
      flattenSets(snapshot({ sets: [set({ deleted_at: localNoon(2026, 3, 5), deleted: 1 })] })),
    ).toEqual([]);
    expect(
      flattenSets(snapshot({ workouts: [workout({ deleted_at: localNoon(2026, 3, 5), deleted: 1 })] })),
    ).toEqual([]);
  });

  it("returns facts in chronological order", () => {
    const facts = flattenSets(
      snapshot({
        workouts: [
          workout({ id: "w2", started_at: localNoon(2026, 3, 10) }),
          workout({ id: "w1", started_at: localNoon(2026, 3, 4) }),
        ],
        workoutExercises: [
          link({ id: "we1", workout_id: "w1" }),
          link({ id: "we2", workout_id: "w2" }),
        ],
        sets: [
          set({ id: "s1", workout_exercise_id: "we1" }),
          set({ id: "s2", workout_exercise_id: "we2" }),
        ],
      }),
    );
    expect(facts.map((entry) => entry.workoutId)).toEqual(["w1", "w2"]);
  });

  it("filters by gym", () => {
    expect(
      flattenSets(snapshot(), { ...EMPTY_ANALYTICS_FILTERS, gymId: "gym-b" }),
    ).toEqual([]);
  });

  it("filters by local-day range inclusively", () => {
    const data = snapshot();
    expect(
      flattenSets(data, { ...EMPTY_ANALYTICS_FILTERS, from: "2026-03-04", to: "2026-03-04" }),
    ).toHaveLength(1);
    expect(flattenSets(data, { ...EMPTY_ANALYTICS_FILTERS, from: "2026-03-05" })).toHaveLength(
      0,
    );
  });

  it("filters by muscle group, equipment, set type and exercise", () => {
    const data = snapshot();
    const withFilter = (patch: Partial<typeof EMPTY_ANALYTICS_FILTERS>) =>
      flattenSets(data, { ...EMPTY_ANALYTICS_FILTERS, ...patch });

    expect(withFilter({ muscleGroupId: "mg-chest" })).toHaveLength(1);
    expect(withFilter({ muscleGroupId: "mg-back" })).toHaveLength(0);
    expect(withFilter({ equipmentId: "eq-barbell" })).toHaveLength(1);
    expect(withFilter({ equipmentId: "eq-cable" })).toHaveLength(0);
    expect(withFilter({ setTypeId: "working" })).toHaveLength(1);
    expect(withFilter({ setTypeId: "warmup" })).toHaveLength(0);
    expect(withFilter({ exerciseId: "ex-bench" })).toHaveLength(1);
    expect(withFilter({ exerciseId: "ex-row" })).toHaveLength(0);
  });

  it("combines filters with AND", () => {
    const facts = flattenSets(snapshot(), {
      ...EMPTY_ANALYTICS_FILTERS,
      gymId: "gym-a",
      muscleGroupId: "mg-chest",
      setTypeId: "working",
    });
    expect(facts).toHaveLength(1);
  });

  it("ignores orphaned sets and links", () => {
    expect(flattenSets(snapshot({ workoutExercises: [], sets: [set()] }))).toEqual([]);
    expect(flattenSets(snapshot({ sets: [set({ workout_exercise_id: "missing" })] }))).toEqual(
      [],
    );
  });

  it("resolves an archived exercise so history keeps rendering", () => {
    const facts = flattenSets(
      snapshot({ exercises: [exercise({ deleted_at: localNoon(2026, 4, 1), deleted: 1 })] }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0].exerciseId).toBe("ex-bench");
  });

  it("returns an empty list for an empty snapshot", () => {
    expect(
      flattenSets({ workouts: [], workoutExercises: [], sets: [], exercises: [] }),
    ).toEqual([]);
  });
});

describe("epley1rm (§7.8 A1)", () => {
  it("applies w x (1 + r/30)", () => {
    expect(epley1rm(100, 5)).toBe(116.67);
    expect(epley1rm(225, 1)).toBe(232.5);
  });

  it("excludes sets above 12 reps", () => {
    expect(epley1rm(100, 13)).toBeNull();
    expect(epley1rm(100, 20)).toBeNull();
  });

  it("excludes zero-rep and zero-weight sets", () => {
    expect(epley1rm(100, 0)).toBeNull();
    expect(epley1rm(0, 5)).toBeNull();
  });
});

describe("bestSet / bestE1rm", () => {
  it("picks the heaviest set, breaking ties on reps", () => {
    expect(bestSet([{ weight: 100, reps: 5 }, { weight: 110, reps: 2 }])?.weight).toBe(110);
    expect(bestSet([{ weight: 100, reps: 5 }, { weight: 100, reps: 8 }])?.reps).toBe(8);
  });

  it("returns undefined for no sets", () => {
    expect(bestSet([])).toBeUndefined();
  });

  it("picks the best scoreable e1RM, ignoring high-rep sets", () => {
    // 100x20 is excluded, so 110x2 wins.
    expect(bestE1rm([{ weight: 100, reps: 20 }, { weight: 110, reps: 2 }])).toBe(117.33);
  });

  it("returns null when nothing is scoreable", () => {
    expect(bestE1rm([{ weight: 100, reps: 20 }])).toBeNull();
  });
});

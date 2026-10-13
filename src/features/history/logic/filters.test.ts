import { describe, expect, it } from "vitest";
import { localDayKey } from "@/lib/dates";
import {
  EMPTY_FILTERS,
  applyHistoryFilters,
  type FilterableWorkout,
  type HistoryFilters,
} from "./filters";

function workout(overrides: Partial<FilterableWorkout> = {}): FilterableWorkout {
  return {
    id: "w1",
    started_at: "2026-03-04T18:00:00.000Z",
    gym_id: "gym-a",
    split_day_id: "day-push",
    exerciseIds: ["ex-bench"],
    muscleGroupIds: ["mg-chest"],
    prCount: 0,
    ...overrides,
  };
}

function withFilters(overrides: Partial<HistoryFilters>): HistoryFilters {
  return { ...EMPTY_FILTERS, ...overrides };
}

describe("applyHistoryFilters (§7.7)", () => {
  it("returns everything when no filter is active", () => {
    expect(
      applyHistoryFilters([workout(), workout({ id: "w2" })], EMPTY_FILTERS),
    ).toHaveLength(2);
  });

  it("filters by gym", () => {
    const workouts = [
      workout({ id: "a", gym_id: "gym-a" }),
      workout({ id: "b", gym_id: "gym-b" }),
      workout({ id: "c", gym_id: null }),
    ];
    expect(
      applyHistoryFilters(workouts, withFilters({ gymId: "gym-a" })).map((w) => w.id),
    ).toEqual(["a"]);
  });

  it("filters by split day (focus)", () => {
    const workouts = [
      workout({ id: "a", split_day_id: "day-push" }),
      workout({ id: "b", split_day_id: "day-pull" }),
    ];
    expect(
      applyHistoryFilters(workouts, withFilters({ splitDayId: "day-pull" })).map((w) => w.id),
    ).toEqual(["b"]);
  });

  it("filters by exercise membership", () => {
    const workouts = [
      workout({ id: "a", exerciseIds: ["ex-bench", "ex-squat"] }),
      workout({ id: "b", exerciseIds: ["ex-row"] }),
    ];
    expect(
      applyHistoryFilters(workouts, withFilters({ exerciseId: "ex-squat" })).map((w) => w.id),
    ).toEqual(["a"]);
  });

  it("filters by muscle group membership", () => {
    const workouts = [
      workout({ id: "a", muscleGroupIds: ["mg-chest", "mg-triceps"] }),
      workout({ id: "b", muscleGroupIds: ["mg-back"] }),
    ];
    expect(
      applyHistoryFilters(workouts, withFilters({ muscleGroupId: "mg-triceps" })).map(
        (w) => w.id,
      ),
    ).toEqual(["a"]);
  });

  it("filters to workouts that set a PR", () => {
    const workouts = [workout({ id: "a", prCount: 2 }), workout({ id: "b", prCount: 0 })];
    expect(
      applyHistoryFilters(workouts, withFilters({ hasPr: true })).map((w) => w.id),
    ).toEqual(["a"]);
  });

  it("treats the date range as inclusive on both ends", () => {
    const workouts = [
      workout({ id: "before", started_at: "2026-02-28T12:00:00.000Z" }),
      workout({ id: "start", started_at: "2026-03-01T12:00:00.000Z" }),
      workout({ id: "middle", started_at: "2026-03-04T12:00:00.000Z" }),
      workout({ id: "end", started_at: "2026-03-08T12:00:00.000Z" }),
      workout({ id: "after", started_at: "2026-03-09T12:00:00.000Z" }),
    ];
    const result = applyHistoryFilters(
      workouts,
      withFilters({ from: "2026-03-01", to: "2026-03-08" }),
    );
    expect(result.map((w) => w.id)).toEqual(["start", "middle", "end"]);
  });

  it("uses the LOCAL calendar day, not the UTC instant (AD-8)", () => {
    // Whatever the device's timezone, the filter must agree with `localDayKey`.
    const instant = "2026-03-01T02:00:00.000Z";
    const expected = localDayKey(instant) >= "2026-03-01" ? 1 : 0;
    expect(
      applyHistoryFilters(
        [workout({ id: "late", started_at: instant })],
        withFilters({ from: "2026-03-01" }),
      ),
    ).toHaveLength(expected);
  });

  it("combines filters with AND", () => {
    const workouts = [
      workout({ id: "match", gym_id: "gym-a", muscleGroupIds: ["mg-chest"], prCount: 1 }),
      workout({ id: "wrong-gym", gym_id: "gym-b", muscleGroupIds: ["mg-chest"], prCount: 1 }),
      workout({ id: "no-pr", gym_id: "gym-a", muscleGroupIds: ["mg-chest"], prCount: 0 }),
      workout({ id: "wrong-muscle", gym_id: "gym-a", muscleGroupIds: ["mg-back"], prCount: 1 }),
    ];
    const result = applyHistoryFilters(
      workouts,
      withFilters({ gymId: "gym-a", muscleGroupId: "mg-chest", hasPr: true }),
    );
    expect(result.map((w) => w.id)).toEqual(["match"]);
  });

  it("narrows monotonically: adding a filter never adds results", () => {
    const workouts = [
      workout({ id: "a", gym_id: "gym-a", prCount: 1 }),
      workout({ id: "b", gym_id: "gym-b", prCount: 1 }),
      workout({ id: "c", gym_id: "gym-a", prCount: 0 }),
    ];
    const one = applyHistoryFilters(workouts, withFilters({ gymId: "gym-a" }));
    const two = applyHistoryFilters(workouts, withFilters({ gymId: "gym-a", hasPr: true }));
    expect(two.length).toBeLessThanOrEqual(one.length);
    expect(two.map((w) => w.id)).toEqual(["a"]);
  });

  it("preserves the input order", () => {
    const workouts = [workout({ id: "z" }), workout({ id: "a" }), workout({ id: "m" })];
    expect(applyHistoryFilters(workouts, EMPTY_FILTERS).map((w) => w.id)).toEqual([
      "z",
      "a",
      "m",
    ]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(applyHistoryFilters([workout()], withFilters({ gymId: "nope" }))).toEqual([]);
  });
});

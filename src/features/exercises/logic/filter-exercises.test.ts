import { describe, expect, it } from "vitest";
import type { Exercise } from "@/lib/db-types";
import {
  filterExercises,
  type ExerciseFilterCriteria,
} from "./filter-exercises";

function exercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: "ex-1",
    user_id: "local",
    created_at: "2026-03-01T10:00:00.000Z",
    updated_at: "2026-03-01T10:00:00.000Z",
    deleted_at: null,
    deleted: 0,
    name: "Barbell Back Squat",
    type: "weight",
    equipment_id: null,
    muscle_group_ids: [],
    notes: "",
    plate_calc_enabled: false,
    bar_weight: 45,
    plate_mode: "per_side",
    ...overrides,
  };
}

function withCriteria(overrides: Partial<ExerciseFilterCriteria> = {}): ExerciseFilterCriteria {
  return {
    type: "all",
    muscleGroupIds: [],
    equipmentIds: [],
    query: "",
    ...overrides,
  };
}

describe("filterExercises (§7.5 Exercise Picker)", () => {
  it("returns every exercise, alphabetical, when nothing is filtered", () => {
    const exercises = [
      exercise({ id: "c", name: "Deadlift" }),
      exercise({ id: "a", name: "Bench Press" }),
      exercise({ id: "b", name: "Cable Fly" }),
    ];

    expect(
      filterExercises(exercises, withCriteria()).map((item) => item.name),
    ).toEqual(["Bench Press", "Cable Fly", "Deadlift"]);
  });

  it("filters by type", () => {
    const exercises = [
      exercise({ id: "w", name: "Bench Press", type: "weight" }),
      exercise({ id: "c", name: "Treadmill", type: "cardio" }),
    ];

    expect(
      filterExercises(exercises, withCriteria({ type: "cardio" })).map((item) => item.id),
    ).toEqual(["c"]);
  });

  it("matches an exercise that trains ANY of the selected muscle groups", () => {
    const exercises = [
      exercise({ id: "chest", muscle_group_ids: ["mg-chest"] }),
      exercise({ id: "legs", muscle_group_ids: ["mg-quads", "mg-glutes"] }),
      exercise({ id: "unset", muscle_group_ids: [] }),
    ];

    expect(
      filterExercises(
        exercises,
        withCriteria({ muscleGroupIds: ["mg-chest", "mg-quads"] }),
      ).map((item) => item.id),
    ).toEqual(["chest", "legs"]);
  });

  it("treats an empty muscle-group selection as no filter", () => {
    const exercises = [exercise({ id: "unset", muscle_group_ids: [] })];

    expect(filterExercises(exercises, withCriteria())).toHaveLength(1);
  });

  it("filters by the gym's available equipment and drops exercises with none", () => {
    const exercises = [
      exercise({ id: "barbell", equipment_id: "eq-barbell" }),
      exercise({ id: "dumbbell", equipment_id: "eq-dumbbell" }),
      exercise({ id: "bodyweight", equipment_id: null }),
    ];

    expect(
      filterExercises(exercises, withCriteria({ equipmentIds: ["eq-barbell"] })).map(
        (item) => item.id,
      ),
    ).toEqual(["barbell"]);
  });

  it("treats an empty equipment selection as no filter", () => {
    const exercises = [
      exercise({ id: "barbell", equipment_id: "eq-barbell" }),
      exercise({ id: "bodyweight", equipment_id: null }),
    ];

    expect(filterExercises(exercises, withCriteria())).toHaveLength(2);
  });

  it("searches by name case-insensitively", () => {
    const exercises = [
      exercise({ id: "squat", name: "Barbell Back Squat" }),
      exercise({ id: "bench", name: "Bench Press" }),
    ];

    expect(
      filterExercises(exercises, withCriteria({ query: "  SQUAT " })).map(
        (item) => item.id,
      ),
    ).toEqual(["squat"]);
  });

  it("combines the focus and gym pre-filters with the search box", () => {
    const exercises = [
      exercise({
        id: "in-gym",
        name: "Barbell Bench Press",
        muscle_group_ids: ["mg-chest"],
        equipment_id: "eq-barbell",
      }),
      exercise({
        id: "other-muscle",
        name: "Barbell Curl",
        muscle_group_ids: ["mg-biceps"],
        equipment_id: "eq-barbell",
      }),
      exercise({
        id: "other-equipment",
        name: "Cable Fly",
        muscle_group_ids: ["mg-chest"],
        equipment_id: "eq-cable",
      }),
    ];

    expect(
      filterExercises(
        exercises,
        withCriteria({
          muscleGroupIds: ["mg-chest"],
          equipmentIds: ["eq-barbell"],
          query: "bench",
        }),
      ).map((item) => item.id),
    ).toEqual(["in-gym"]);
  });
});

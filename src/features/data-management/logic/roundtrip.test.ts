import { describe, expect, it } from "vitest";
import type { Snapshot } from "./v2-json-export";
import { buildV2Json, serialiseV2Json } from "./v2-json-export";
import { importV2Json } from "./v2-json-import";
import { buildV2Csv } from "./v2-csv-export";
import { importV2Csv } from "./v2-csv-import";
import { detectFormat } from "./detect";
import { emptyExisting, type ImportPlan } from "./types";

/**
 * §10.3 round-trip: export → reset → import must reproduce the database exactly.
 *
 * The test is pure: `applyPlan` in `replace` mode writes precisely the rows on the
 * plan, so comparing the plan to the original snapshot proves the database ends up
 * identical without needing IndexedDB.
 */

const TS = "2026-01-15T09:00:00.000Z";
const LATER = "2026-03-02T18:30:00.000Z";

const base = (id: string) => ({
  id,
  user_id: "local",
  created_at: TS,
  updated_at: LATER,
  deleted_at: null,
  deleted: 0 as const,
});

/** A note with a comma, a real newline and a quote — the CSV worst case. */
const TRICKY_NOTE = 'Felt heavy, "grindy"\nDropped to 315 after this.';

const PROFILE = {
  ...base("profile-1"),
  username: "joshmiller",
  avatar_url: null,
  dob: "1994-04-02",
  gender: "male" as const,
  weight_unit: "lbs" as const,
  theme_mode: "dark" as const,
  accent: "emerald" as const,
  nav_orientation: "bottom" as const,
  last_gym_id: "gym-1",
};

/** Reference data: the small tables plus the exercise library. */
function referenceTables() {
  return {
    gyms: [
      { ...base("gym-1"), name: "Lifestyles (Green)" },
      { ...base("gym-2"), name: "Home Garage" },
      // Soft-deleted: must not appear in an export.
      { ...base("gym-dead"), name: "Closed Gym", deleted_at: LATER, deleted: 1 as const },
    ],
    muscleGroups: [
      { ...base("mg-1"), name: "Quads" },
      { ...base("mg-2"), name: "Calves" },
    ],
    equipment: [
      { ...base("eq-1"), name: "Barbell", gym_ids: ["gym-1"] },
      { ...base("eq-2"), name: "Treadmill", gym_ids: [] },
    ],
    setTypes: [
      { ...base("st-1"), name: "Working Set", counts_for_prs: true, sort_order: 0 },
      { ...base("st-2"), name: "Warm-up", counts_for_prs: false, sort_order: 1 },
    ],
    plates: [{ ...base("plate-1"), weight: 45, unit: "lbs" as const }],
    exercises: [
      {
        ...base("ex-1"),
        name: "Barbell Back Squat",
        type: "weight" as const,
        equipment_id: "eq-1",
        muscle_group_ids: ["mg-1"],
        notes: TRICKY_NOTE,
        plate_calc_enabled: true,
        bar_weight: 45,
        plate_mode: "per_side" as const,
      },
      {
        ...base("ex-2"),
        name: "Treadmill Run",
        type: "cardio" as const,
        equipment_id: "eq-2",
        muscle_group_ids: [],
        notes: "",
        plate_calc_enabled: false,
        bar_weight: 0,
        plate_mode: "total" as const,
      },
    ],
    splits: [{ ...base("split-1"), name: "Upper / Lower", is_active: true }],
    splitDays: [
      {
        ...base("sd-1"),
        split_id: "split-1",
        name: "Lower",
        position: 0,
        muscle_group_ids: ["mg-1", "mg-2"],
      },
    ],
  };
}

/** Log data: the two tables that carry the user's actual training. */
function logTables() {
  return {
    workouts: [
      {
        ...base("w-1"),
        title: "Legs (Quad Focus)",
        status: "completed" as const,
        started_at: "2026-07-26T17:05:00.000Z",
        ended_at: "2026-07-26T18:20:00.000Z",
        paused_at: null,
        paused_total_seconds: 120,
        duration_seconds: 4500,
        gym_id: "gym-1",
        gym_other: null,
        split_day_id: "sd-1",
        focus_label: "Lower",
        notes: "Good session",
      },
      {
        // No exercises at all: it must still survive both round-trips.
        ...base("w-2"),
        title: "Quick Arms",
        status: "completed" as const,
        started_at: "2026-08-02T17:00:00.000Z",
        ended_at: null,
        paused_at: null,
        paused_total_seconds: 0,
        duration_seconds: null,
        gym_id: null,
        gym_other: "Hotel gym",
        split_day_id: null,
        focus_label: "Custom",
        notes: "",
      },
    ],
    workoutExercises: [
      { ...base("link-1"), workout_id: "w-1", exercise_id: "ex-1", position: 0, superset_id: null, notes: "" },
      { ...base("link-2"), workout_id: "w-1", exercise_id: "ex-2", position: 1, superset_id: null, notes: "" },
    ],
    sets: [
      {
        ...base("set-1"),
        workout_exercise_id: "link-1",
        position: 1,
        set_type_id: "st-1",
        weight: 335,
        reps: 5,
        duration_seconds: null,
        distance: null,
        speed: null,
        completed: true,
        completed_at: "2026-07-26T17:20:00.000Z",
        plate_config: { bar: 45, mode: "per_side" as const, plates: { "45": 3 } },
      },
      {
        ...base("set-2"),
        workout_exercise_id: "link-2",
        position: 1,
        set_type_id: "st-1",
        weight: 0,
        reps: 0,
        duration_seconds: 900,
        distance: 1.5,
        speed: 6,
        completed: true,
        completed_at: null,
        plate_config: null,
      },
    ],
    bodyWeights: [
      { ...base("bw-1"), measured_at: "2026-01-27T12:00:00.000Z", weight: 168.4 },
      { ...base("bw-2"), measured_at: "2026-01-27T20:30:00.000Z", weight: 169.6 },
    ],
  };
}

function makeSnapshot(): Snapshot {
  return { profile: PROFILE, ...referenceTables(), ...logTables() };
}

/** The tables an export/import is expected to reproduce. */
function tablesOf(plan: ImportPlan) {
  return {
    gyms: plan.gyms,
    muscleGroups: plan.muscleGroups,
    equipment: plan.equipment,
    setTypes: plan.setTypes,
    plates: plan.plates,
    exercises: plan.exercises,
    splits: plan.splits,
    splitDays: plan.splitDays,
    workouts: plan.workouts,
    workoutExercises: plan.workoutExercises,
    sets: plan.sets,
    bodyWeights: plan.bodyWeights,
  };
}

/** What the snapshot should look like after a round-trip: live rows only. */
function expected(snapshot: Snapshot) {
  const live = <T extends { deleted_at: string | null }>(rows: T[]) =>
    rows.filter((row) => row.deleted_at === null);

  return {
    gyms: live(snapshot.gyms),
    muscleGroups: live(snapshot.muscleGroups),
    equipment: live(snapshot.equipment),
    setTypes: live(snapshot.setTypes),
    plates: live(snapshot.plates),
    exercises: live(snapshot.exercises),
    splits: live(snapshot.splits),
    splitDays: live(snapshot.splitDays),
    workouts: live(snapshot.workouts),
    workoutExercises: live(snapshot.workoutExercises),
    sets: live(snapshot.sets),
    bodyWeights: live(snapshot.bodyWeights),
  };
}

const snapshot = makeSnapshot();

describe("v2 JSON round-trip (§10.3)", () => {
  const file = buildV2Json(snapshot, { exportedAt: TS, appVersion: "2.0.0" });
  const text = serialiseV2Json(file);
  const plan = importV2Json(JSON.parse(text), emptyExisting(), "replace");

  it("detects its own output as a v2 JSON export", () => {
    expect(detectFormat(text)).toBe("v2-json");
  });

  it("reproduces every table exactly", () => {
    expect(tablesOf(plan)).toEqual(expected(snapshot));
  });

  it("reproduces the profile exactly", () => {
    expect(plan.profile).toEqual(snapshot.profile);
  });

  it("preserves created_at and updated_at rather than bumping them", () => {
    for (const row of plan.sets) {
      expect(row.created_at).toBe(TS);
      expect(row.updated_at).toBe(LATER);
    }
  });

  it("preserves a null duration as null, not 0", () => {
    expect(plan.workouts.find((row) => row.id === "w-2")?.duration_seconds).toBeNull();
  });

  it("preserves a plate config object", () => {
    expect(plan.sets.find((row) => row.id === "set-1")?.plate_config).toEqual({
      bar: 45,
      mode: "per_side",
      plates: { "45": 3 },
    });
  });

  it("omits soft-deleted rows", () => {
    expect(plan.gyms.map((row) => row.id)).toEqual(["gym-1", "gym-2"]);
  });

  it("keeps a workout that has no exercises", () => {
    expect(plan.workouts.map((row) => row.id)).toContain("w-2");
    expect(plan.workoutExercises.filter((row) => row.workout_id === "w-2")).toHaveLength(0);
  });

  it("reports no skipped rows", () => {
    expect(plan.report.skipped).toEqual([]);
  });

  it("re-importing its own output in merge mode adds nothing", () => {
    const existing = {
      ...emptyExisting(),
      gyms: plan.gyms,
      muscleGroups: plan.muscleGroups,
      equipment: plan.equipment,
      setTypes: plan.setTypes,
      plates: plan.plates,
      exercises: plan.exercises,
      workouts: plan.workouts,
      bodyWeights: plan.bodyWeights,
    };

    const second = importV2Json(JSON.parse(text), existing, "merge");

    expect(second.workouts).toHaveLength(0);
    expect(second.exercises).toHaveLength(0);
    expect(second.bodyWeights).toHaveLength(0);
  });
});

describe("v2 CSV round-trip (§10.3)", () => {
  const text = buildV2Csv(snapshot);
  const plan = importV2Csv(text, emptyExisting(), "replace");

  it("detects its own output as a v2 CSV export", () => {
    expect(detectFormat(text)).toBe("v2-csv");
  });

  it("reproduces every table exactly", () => {
    expect(tablesOf(plan)).toEqual(expected(snapshot));
  });

  it("reproduces the profile exactly", () => {
    expect(plan.profile).toEqual(snapshot.profile);
  });

  it("survives a note containing a comma, a newline and a quote", () => {
    expect(plan.exercises.find((row) => row.id === "ex-1")?.notes).toBe(TRICKY_NOTE);
  });

  it("preserves a null duration as null, not 0", () => {
    expect(plan.workouts.find((row) => row.id === "w-2")?.duration_seconds).toBeNull();
  });

  it("keeps the exercise order inside a workout", () => {
    const positions = plan.workoutExercises
      .filter((row) => row.workout_id === "w-1")
      .map((row) => row.position);
    expect(positions).toEqual([0, 1]);
  });

  it("keeps a workout that has no exercises", () => {
    expect(plan.workouts.map((row) => row.id)).toContain("w-2");
  });

  it("preserves a plate config object", () => {
    expect(plan.sets.find((row) => row.id === "set-1")?.plate_config).toEqual({
      bar: 45,
      mode: "per_side",
      plates: { "45": 3 },
    });
  });

  it("omits soft-deleted rows", () => {
    expect(plan.gyms.map((row) => row.id)).toEqual(["gym-1", "gym-2"]);
  });

  it("reports no skipped rows", () => {
    expect(plan.report.skipped).toEqual([]);
  });
});

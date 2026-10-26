import { describe, expect, it } from "vitest";
import {
  defaultSetTypeId,
  pickFirstSetOfExercise,
  pickPrefillSet,
  resolvePrefill,
  warmupSetTypeId,
  type PriorSetCandidate,
  type SetTypeLike,
} from "./prefill";

const WORKING = "type-working";
const WARMUP = "type-warmup";
const GYM_A = "gym-a";
const GYM_B = "gym-b";

function candidate(overrides: Partial<PriorSetCandidate> = {}): PriorSetCandidate {
  return {
    setTypeId: WORKING,
    weight: 135,
    reps: 5,
    plateConfig: null,
    gymId: GYM_A,
    workoutStartedAt: "2026-03-01T10:00:00.000Z",
    workoutExercisePosition: 0,
    setPosition: 0,
    ...overrides,
  };
}

describe("pickPrefillSet (AD-11)", () => {
  it("uses the most recent workout", () => {
    const older = candidate({
      weight: 135,
      workoutStartedAt: "2026-02-01T10:00:00.000Z",
    });
    const newer = candidate({
      weight: 155,
      workoutStartedAt: "2026-03-01T10:00:00.000Z",
    });
    const picked = pickPrefillSet({
      candidates: [older, newer],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(155);
  });

  it("takes the FIRST set of that type within the workout, not the heaviest", () => {
    const first = candidate({ weight: 135, setPosition: 0 });
    const second = candidate({ weight: 155, setPosition: 1 });
    const picked = pickPrefillSet({
      candidates: [second, first],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(135);
  });

  it("prefers the same gym even when another gym is more recent", () => {
    const otherGymNewer = candidate({
      weight: 999,
      gymId: GYM_B,
      workoutStartedAt: "2026-04-01T10:00:00.000Z",
    });
    const sameGymOlder = candidate({
      weight: 155,
      gymId: GYM_A,
      workoutStartedAt: "2026-03-01T10:00:00.000Z",
    });
    const picked = pickPrefillSet({
      candidates: [otherGymNewer, sameGymOlder],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(155);
  });

  it("falls back to any gym when the same gym has no matching set", () => {
    const picked = pickPrefillSet({
      candidates: [candidate({ weight: 205, gymId: GYM_B })],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(205);
  });

  it("does not filter by gym when the current workout has no gym", () => {
    const picked = pickPrefillSet({
      candidates: [candidate({ weight: 205, gymId: GYM_B })],
      setTypeId: WORKING,
      currentGymId: null,
    });
    expect(picked?.weight).toBe(205);
  });

  it("ignores sets of a different type", () => {
    const picked = pickPrefillSet({
      candidates: [
        candidate({ setTypeId: WARMUP, weight: 45 }),
        candidate({ setTypeId: WORKING, weight: 135, setPosition: 1 }),
      ],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(135);
  });

  it("returns undefined when no set of that type exists", () => {
    expect(
      pickPrefillSet({
        candidates: [candidate({ setTypeId: WARMUP })],
        setTypeId: WORKING,
        currentGymId: GYM_A,
      }),
    ).toBeUndefined();
  });

  it("returns undefined with no history at all", () => {
    expect(
      pickPrefillSet({ candidates: [], setTypeId: WORKING, currentGymId: GYM_A }),
    ).toBeUndefined();
  });

  it("carries the plate config through", () => {
    const plateConfig = { bar: 45, mode: "per_side" as const, plates: { "45": 2 } };
    const picked = pickPrefillSet({
      candidates: [candidate({ plateConfig })],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(picked?.plateConfig).toEqual(plateConfig);
  });
});

describe("pickFirstSetOfExercise", () => {
  it("takes the first set of the most recent workout regardless of type", () => {
    const warmup = candidate({ setTypeId: WARMUP, weight: 45, setPosition: 0 });
    const working = candidate({ setTypeId: WORKING, weight: 135, setPosition: 1 });
    const picked = pickFirstSetOfExercise({
      candidates: [working, warmup],
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(45);
  });

  it("uses the first set even when it is not a warm-up", () => {
    const first = candidate({ setTypeId: WORKING, weight: 135, setPosition: 0 });
    const second = candidate({ setTypeId: WORKING, weight: 155, setPosition: 1 });
    const picked = pickFirstSetOfExercise({
      candidates: [second, first],
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(135);
  });

  it("prefers the same gym even when another gym is more recent", () => {
    const otherGymNewer = candidate({
      weight: 999,
      gymId: GYM_B,
      workoutStartedAt: "2026-04-01T10:00:00.000Z",
    });
    const sameGymOlder = candidate({
      weight: 155,
      gymId: GYM_A,
      workoutStartedAt: "2026-03-01T10:00:00.000Z",
    });
    const picked = pickFirstSetOfExercise({
      candidates: [otherGymNewer, sameGymOlder],
      currentGymId: GYM_A,
    });
    expect(picked?.weight).toBe(155);
  });

  it("returns undefined with no history", () => {
    expect(
      pickFirstSetOfExercise({ candidates: [], currentGymId: GYM_A }),
    ).toBeUndefined();
  });
});

describe("defaultSetTypeId (AD-11)", () => {
  it("uses the caller's default for the first set", () => {
    expect(defaultSetTypeId(undefined, WARMUP)).toBe(WARMUP);
  });

  it("copies the previous set's type", () => {
    expect(defaultSetTypeId({ setTypeId: WORKING }, WARMUP)).toBe(WORKING);
  });
});

describe("warmupSetTypeId (§7.3)", () => {
  function type(overrides: Partial<SetTypeLike> = {}): SetTypeLike {
    return {
      id: "st-1",
      name: "Set",
      counts_for_prs: true,
      sort_order: 0,
      ...overrides,
    };
  }

  it("picks the type named for warm-ups", () => {
    const types = [
      type({ id: "working", name: "Working Set", sort_order: 1 }),
      type({ id: "warmup", name: "Warm-up", counts_for_prs: false, sort_order: 0 }),
      type({ id: "cooldown", name: "Cool-down", counts_for_prs: false, sort_order: 2 }),
    ];
    expect(warmupSetTypeId(types)).toBe("warmup");
  });

  it("accepts 'Warm Up' and 'Warmup' spellings", () => {
    expect(warmupSetTypeId([type({ id: "w", name: "Warm Up" })])).toBe("w");
    expect(warmupSetTypeId([type({ id: "w", name: "Warmup" })])).toBe("w");
  });

  it("falls back to the first type that does not count for PRs", () => {
    const types = [
      type({ id: "working", name: "Working Set", sort_order: 0 }),
      type({ id: "backoff", name: "Back-off", counts_for_prs: false, sort_order: 1 }),
      type({ id: "cooldown", name: "Cool-down", counts_for_prs: false, sort_order: 2 }),
    ];
    expect(warmupSetTypeId(types)).toBe("backoff");
  });

  it("falls back to the first configured type when every type counts for PRs", () => {
    const types = [
      type({ id: "second", name: "Second", sort_order: 1 }),
      type({ id: "first", name: "First", sort_order: 0 }),
    ];
    expect(warmupSetTypeId(types)).toBe("first");
  });

  it("returns an empty string when there are no set types", () => {
    expect(warmupSetTypeId([])).toBe("");
  });
});

describe("resolvePrefill fallback chain", () => {
  it("prefers history over the previous set in the exercise", () => {
    const result = resolvePrefill({
      candidates: [candidate({ weight: 155 })],
      setTypeId: WORKING,
      currentGymId: GYM_A,
      previousSetInExercise: { weight: 135, reps: 8, plateConfig: null },
    });
    expect(result.weight).toBe(155);
  });

  it("falls back to the previous set in the current exercise", () => {
    const result = resolvePrefill({
      candidates: [],
      setTypeId: WORKING,
      currentGymId: GYM_A,
      previousSetInExercise: { weight: 135, reps: 8, plateConfig: null },
    });
    expect(result.weight).toBe(135);
    expect(result.reps).toBe(8);
  });

  it("leaves the field blank when there is nothing to copy", () => {
    const result = resolvePrefill({
      candidates: [],
      setTypeId: WORKING,
      currentGymId: GYM_A,
    });
    expect(result.weight).toBe("");
    expect(result.reps).toBe("");
    expect(result.plateConfig).toBeNull();
  });
});

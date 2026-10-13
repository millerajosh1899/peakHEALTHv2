import { describe, expect, it } from "vitest";
import { OVERALL_SCOPE } from "./buildBoard";
import {
  activeRecords,
  buildBoardsForExercise,
  describeRecords,
  isActive,
  prLabels,
  recordsForSet,
  scopesForSets,
  type ScopedSetFact,
} from "./boards";
import { counterFactory, factOn } from "./test-factories";

const GYM_A = "gym-a";
const GYM_B = "gym-b";

/** A scoped set fact at a given gym. */
function scoped(
  setId: string,
  weight: number,
  reps: number,
  date: string,
  gymId: string | null,
  gymIsOther = false,
): ScopedSetFact {
  return { ...factOn(setId, weight, reps, date), gymId, gymIsOther };
}

function build(sets: ScopedSetFact[]) {
  return buildBoardsForExercise({
    exerciseId: "ex-1",
    sets,
    makeId: counterFactory(),
  });
}

describe("required test 8: gym scope is isolated from overall", () => {
  it("keeps a gym record active even when the overall board retires it", () => {
    const records = build([
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      // 200x5 (not 200x1): dominance needs >= on BOTH axes, so a heavier set
      // with fewer reps would NOT retire 100x5.
      scoped("b1", 200, 5, "2026-03-08", GYM_B),
    ]);

    const overall = records.filter((record) => record.scope === OVERALL_SCOPE);
    const gymA = records.filter((record) => record.scope === GYM_A);
    const gymB = records.filter((record) => record.scope === GYM_B);

    // Overall sees both gyms, so 200x5 dominates 100x5.
    expect(activeRecords(overall)).toHaveLength(1);
    expect(activeRecords(overall)[0].weight).toBe(200);
    expect(overall.find((record) => record.weight === 100)?.retired_at).toBe(
      "2026-03-08T10:00:00.000Z",
    );

    // Each gym board sees only its own sets, so both records stay active.
    expect(activeRecords(gymA)).toHaveLength(1);
    expect(activeRecords(gymA)[0].weight).toBe(100);
    expect(activeRecords(gymA)[0].retired_at).toBeNull();

    expect(activeRecords(gymB)).toHaveLength(1);
    expect(activeRecords(gymB)[0].weight).toBe(200);
  });

  it("keeps both records when a heavier set has fewer reps (Pareto frontier)", () => {
    // 200x1 does not dominate 100x5, so both remain on the overall board.
    const records = build([
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      scoped("b1", 200, 1, "2026-03-08", GYM_B),
    ]);
    const overall = records.filter((record) => record.scope === OVERALL_SCOPE);
    expect(activeRecords(overall).map((record) => record.weight)).toEqual([200, 100]);
  });

  it("runs the identical algorithm per scope, so PR labels can differ", () => {
    // 100x5 is the first PR at gym A (both labels), and inside gym A a later
    // 100x6 is a Rep PR only — exactly as it would be on the overall board.
    const records = build([
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      scoped("a2", 100, 6, "2026-03-08", GYM_A),
    ]);

    const gymA = records.filter((record) => record.scope === GYM_A);
    expect(prLabels(gymA[0])).toEqual(["Weight PR", "Rep PR"]);
    expect(prLabels(gymA[1])).toEqual(["Rep PR"]);
    expect(activeRecords(gymA)).toHaveLength(1);
  });

  it("gives each gym an independent board", () => {
    const records = build([
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      scoped("b1", 200, 1, "2026-03-08", GYM_B),
    ]);
    const scopes = new Set(records.map((record) => record.scope));
    expect(scopes).toEqual(new Set([OVERALL_SCOPE, GYM_A, GYM_B]));
  });
});

describe("scopesForSets (AD-11)", () => {
  it("always includes Overall", () => {
    expect(scopesForSets([])).toEqual([OVERALL_SCOPE]);
  });

  it("counts a workout with no gym toward Overall only", () => {
    const sets = [scoped("s1", 100, 5, "2026-03-01", null)];
    expect(scopesForSets(sets)).toEqual([OVERALL_SCOPE]);
  });

  it("counts an 'Other' free-text gym toward Overall only", () => {
    const sets = [scoped("s1", 100, 5, "2026-03-01", "hotel", true)];
    expect(scopesForSets(sets)).toEqual([OVERALL_SCOPE]);
  });

  it("adds one scope per distinct gym", () => {
    const sets = [
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      scoped("a2", 105, 5, "2026-03-08", GYM_A),
      scoped("b1", 200, 1, "2026-03-15", GYM_B),
    ];
    expect(scopesForSets(sets).sort()).toEqual([GYM_A, GYM_B, OVERALL_SCOPE].sort());
  });
});

describe("board helpers", () => {
  it("isActive is true only for un-retired records", () => {
    expect(isActive({ retired_at: null })).toBe(true);
    expect(isActive({ retired_at: "2026-03-08T10:00:00.000Z" })).toBe(false);
  });

  it("activeRecords sorts heaviest first", () => {
    const records = build([
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      scoped("a2", 105, 1, "2026-03-08", GYM_A),
    ]).filter((record) => record.scope === GYM_A);

    expect(activeRecords(records).map((record) => record.weight)).toEqual([105, 100]);
  });

  it("recordsForSet finds the records a set created (PR-14)", () => {
    const records = build([
      scoped("a1", 100, 5, "2026-03-01", GYM_A),
      scoped("a2", 105, 1, "2026-03-08", GYM_A),
    ]);
    expect(recordsForSet(records, "a2").length).toBeGreaterThan(0);
    expect(recordsForSet(records, "nope")).toEqual([]);
  });

  it("describeRecords summarises labels, weight x reps and scope", () => {
    const records = build([scoped("a1", 100, 5, "2026-03-01", GYM_A)]);
    const overall = records.filter((record) => record.scope === OVERALL_SCOPE);
    expect(describeRecords(overall, [{ scope: OVERALL_SCOPE, label: "Overall" }])).toBe(
      "Weight PR + Rep PR · 100 × 5 (Overall)",
    );
  });

  it("describeRecords returns an empty string for no records", () => {
    expect(describeRecords([], [])).toBe("");
  });
});

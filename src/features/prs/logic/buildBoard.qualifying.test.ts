import { describe, expect, it } from "vitest";
import { buildBoard, dominates, isQualifyingSet, type PrSetFact } from "./buildBoard";
import { activeRecords, prLabels } from "./boards";
import { counterFactory, fact, factOn } from "./test-factories";

/** Required tests 9 and 10, plus the PR-6 / PR-13 history rules. */
function build(sets: PrSetFact[]) {
  return buildBoard({
    exerciseId: "ex-1",
    scope: "overall",
    sets,
    makeId: counterFactory(),
  });
}

describe("required test 9: warm-up sets are ignored", () => {
  it("does not qualify a set whose type does not count for PRs (AD-11)", () => {
    expect(
      isQualifyingSet({
        completed: true,
        reps: 10,
        exerciseType: "weight",
        countsForPrs: false,
      }),
    ).toBe(false);
  });

  it("does not qualify an incomplete set", () => {
    expect(
      isQualifyingSet({
        completed: false,
        reps: 5,
        exerciseType: "weight",
        countsForPrs: true,
      }),
    ).toBe(false);
  });

  it("does not qualify a cardio exercise", () => {
    expect(
      isQualifyingSet({
        completed: true,
        reps: 5,
        exerciseType: "cardio",
        countsForPrs: true,
      }),
    ).toBe(false);
  });

  it("does not qualify a zero-rep set", () => {
    expect(
      isQualifyingSet({
        completed: true,
        reps: 0,
        exerciseType: "weight",
        countsForPrs: true,
      }),
    ).toBe(false);
  });

  it("qualifies a completed working set", () => {
    expect(
      isQualifyingSet({
        completed: true,
        reps: 5,
        exerciseType: "weight",
        countsForPrs: true,
      }),
    ).toBe(true);
  });

  it("leaves the board empty when the caller filters every set out", () => {
    const warmup = fact("warmup", 45, 10);
    const qualifying = [warmup].filter(() => false);
    expect(build(qualifying)).toEqual([]);
  });
});

describe("required test 10: bodyweight with 0 added weight", () => {
  it("gives the first set both labels (PR-8), then behaves reps-only (PR-10)", () => {
    const records = build([
      fact("s1", 0, 5, { setPosition: 0 }),
      fact("s2", 0, 8, { setPosition: 1 }),
    ]);

    expect(records).toHaveLength(2);
    const [first, second] = records;

    // D-9: the first qualifying set is both, per PR-8.
    expect(first.is_weight_pr).toBe(true);
    expect(prLabels(first)).toEqual(["Weight PR", "Rep PR"]);

    // Afterwards `0 > max(active.weight) === 0` is false, so reps-only.
    expect(second.is_weight_pr).toBe(false);
    expect(prLabels(second)).toEqual(["Rep PR"]);

    // 0x8 dominates 0x5, so the earlier record is retired.
    expect(first.retired_at).toBe("2026-03-01T10:00:00.000Z");
    expect(activeRecords(records)).toEqual([second]);
  });

  it("does not treat fewer reps at the same added weight as a PR", () => {
    const records = build([
      fact("s1", 0, 10, { setPosition: 0 }),
      fact("s2", 0, 5, { setPosition: 1 }),
    ]);
    expect(records).toHaveLength(1);
    expect(activeRecords(records)).toHaveLength(1);
  });

  it("treats added weight on a bodyweight exercise like any other weight", () => {
    const records = build([fact("s1", 0, 10), factOn("s2", 25, 10, "2026-03-08")]);
    expect(records[1].is_weight_pr).toBe(true);
    expect(records[0].retired_at).toBe("2026-03-08T10:00:00.000Z");
  });
});

describe("dominance and history (PR-6, PR-13)", () => {
  it("implements dominates as >= on both axes", () => {
    expect(dominates({ weight: 100, reps: 5 }, { weight: 100, reps: 5 })).toBe(true);
    expect(dominates({ weight: 100, reps: 5 }, { weight: 105, reps: 5 })).toBe(false);
    expect(dominates({ weight: 105, reps: 5 }, { weight: 100, reps: 8 })).toBe(false);
    expect(dominates({ weight: 105, reps: 8 }, { weight: 100, reps: 5 })).toBe(true);
  });

  it("keeps retired records with their original date (PR-13)", () => {
    const records = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 100, 6, "2026-03-08"),
    ]);

    const retired = records[0];
    expect(retired.achieved_at).toBe("2026-03-01T10:00:00.000Z");
    expect(retired.retired_at).toBe("2026-03-08T10:00:00.000Z");
    expect(retired.last_matched_at).toBe("2026-03-01T10:00:00.000Z");
  });

  it("is deterministic: the same history always produces the same board", () => {
    const sets = [
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 105, 1, "2026-03-08"),
      factOn("s3", 105, 6, "2026-03-15"),
    ];
    expect(JSON.stringify(build(sets))).toBe(JSON.stringify(build(sets)));
  });

  it("tolerates floating-point weights when matching exactly", () => {
    const records = build([fact("s1", 102.5, 5), factOn("s2", 102.5, 5, "2026-03-08")]);
    expect(records).toHaveLength(1);
    expect(records[0].last_matched_at).toBe("2026-03-08T10:00:00.000Z");
  });

  it("records the exercise id and scope on every record (PR-1)", () => {
    const records = build([fact("s1", 100, 5)]);
    expect(records[0].exercise_id).toBe("ex-1");
    expect(records[0].scope).toBe("overall");
  });
});

import { describe, expect, it } from "vitest";
import { buildBoard, type PrSetFact } from "./buildBoard";
import { activeRecords, prLabels } from "./boards";
import { counterFactory, fact, factOn } from "./test-factories";

/**
 * Required tests 1-5 from brief §9 — the core Pareto-frontier behaviour.
 * Tests 6-10 live in `buildBoard.rules.test.ts`, scopes in `boards.test.ts`.
 */
function build(sets: PrSetFact[]) {
  return buildBoard({
    exerciseId: "ex-1",
    scope: "overall",
    sets,
    makeId: counterFactory(),
  });
}

describe("required test 1: 100x1 then 100x2 in the same workout", () => {
  it("makes the 2nd a Rep PR and retires 100x1", () => {
    const records = build([
      fact("s1", 100, 1, { setPosition: 0 }),
      fact("s2", 100, 2, { setPosition: 1 }),
    ]);

    expect(records).toHaveLength(2);
    const [first, second] = records;

    expect(first.weight).toBe(100);
    expect(first.reps).toBe(1);
    expect(first.retired_at).toBe("2026-03-01T10:00:00.000Z");
    expect(first.replaced_by_id).toBe(second.id);

    expect(second.reps).toBe(2);
    // Not a Weight PR: 100 is not *higher* than the existing max of 100.
    expect(second.is_weight_pr).toBe(false);
    expect(prLabels(second)).toEqual(["Rep PR"]);
    expect(activeRecords(records)).toEqual([second]);
  });
});

describe("required test 2: the first set ever", () => {
  it("gets both labels (PR-8)", () => {
    const records = build([fact("s1", 100, 5)]);

    expect(records).toHaveLength(1);
    expect(records[0].is_weight_pr).toBe(true);
    expect(prLabels(records[0])).toEqual(["Weight PR", "Rep PR"]);
    expect(records[0].retired_at).toBeNull();
  });
});

describe("required test 3: an exact match", () => {
  it("is not a PR, and updates last_matched_at (PR-7)", () => {
    const records = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 100, 5, "2026-03-08"),
    ]);

    expect(records).toHaveLength(1);
    const record = records[0];
    expect(record.retired_at).toBeNull();
    // PR-15: the first occurrence is preserved...
    expect(record.achieved_at).toBe("2026-03-01T10:00:00.000Z");
    // ...while the most recent occurrence moves forward.
    expect(record.last_matched_at).toBe("2026-03-08T10:00:00.000Z");
    expect(record.last_matched_set_id).toBe("s2");
    expect(record.set_id).toBe("s1");
  });

  it("does not create a second record for a repeated match", () => {
    const records = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 100, 5, "2026-03-08"),
      factOn("s3", 100, 5, "2026-03-15"),
    ]);
    expect(records).toHaveLength(1);
    expect(records[0].last_matched_at).toBe("2026-03-15T10:00:00.000Z");
  });
});

describe("required test 4: 105x1 after 100x5", () => {
  it("is a Weight PR + Rep PR, and 100x5 stays active", () => {
    const records = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 105, 1, "2026-03-08"),
    ]);

    expect(records).toHaveLength(2);
    const [five, one] = records;

    expect(one.is_weight_pr).toBe(true);
    expect(prLabels(one)).toEqual(["Weight PR", "Rep PR"]);

    // 105x1 does not dominate 100x5 (fewer reps), so both stay active.
    expect(five.retired_at).toBeNull();
    expect(activeRecords(records)).toHaveLength(2);
  });
});

describe("required test 5: 105x6 retires both (SYSTEM_DESIGN §8.2)", () => {
  it("is labelled Rep PR only, because 105 is not higher than the existing max 105", () => {
    const records = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 105, 1, "2026-03-08"),
      factOn("s3", 105, 6, "2026-03-15"),
    ]);

    expect(records).toHaveLength(3);
    const [five, one, six] = records;

    expect(six.is_weight_pr).toBe(false);
    expect(prLabels(six)).toEqual(["Rep PR"]);

    expect(five.retired_at).toBe("2026-03-15T10:00:00.000Z");
    expect(five.replaced_by_id).toBe(six.id);
    expect(one.retired_at).toBe("2026-03-15T10:00:00.000Z");
    expect(one.replaced_by_id).toBe(six.id);

    expect(activeRecords(records)).toEqual([six]);
  });

  it("shows why: 105 > 105 is false at the moment the set is processed", () => {
    // The rule is about the board as it stands, not the historical maximum.
    const withoutEarlierOneOhFive = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s3", 105, 6, "2026-03-15"),
    ]);
    // With no 105x1 on the board, 105 IS higher than 100, so it is a Weight PR.
    expect(withoutEarlierOneOhFive[1].is_weight_pr).toBe(true);
  });
});

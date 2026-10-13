import { describe, expect, it } from "vitest";
import { buildBoard, compareSetFacts, type PrSetFact } from "./buildBoard";
import { activeRecords, prLabels } from "./boards";
import { counterFactory, fact, factOn } from "./test-factories";

/**
 * Required tests 6 and 7 — rebuild semantics and PR-9 ordering.
 * Tests 9-10 live in `buildBoard.qualifying.test.ts`; scopes in `boards.test.ts`.
 */
function build(sets: PrSetFact[]) {
  return buildBoard({
    exerciseId: "ex-1",
    scope: "overall",
    sets,
    makeId: counterFactory(),
  });
}

describe("required test 6: deleting the set that created a PR", () => {
  it("restores the previous record as active on rebuild (PR-12)", () => {
    const beforeDelete = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 105, 1, "2026-03-08"),
    ]);
    expect(activeRecords(beforeDelete)).toHaveLength(2);

    // The 105x1 set is gone, so the rebuild only sees the 100x5 set.
    const afterDelete = build([factOn("s1", 100, 5, "2026-03-01")]);

    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].weight).toBe(100);
    expect(afterDelete[0].retired_at).toBeNull();
    expect(prLabels(afterDelete[0])).toEqual(["Weight PR", "Rep PR"]);
  });

  it("drops the record entirely when its only set disappears", () => {
    expect(build([])).toEqual([]);
  });

  it("re-activates the previous record when a PR set is un-completed", () => {
    // Un-completing removes the set from the qualifying list, which is the same
    // shape of change as deleting it (PR-11).
    const records = build([factOn("s1", 100, 5, "2026-03-01")]);
    expect(activeRecords(records)).toEqual(records);
    expect(records[0].retired_at).toBeNull();
  });

  it("restores the board when the deleted set was a mid-history PR", () => {
    const full = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 105, 6, "2026-03-08"),
      // 110x6 (not 110x3): dominance needs >= on BOTH axes, so a heavier set
      // with fewer reps would leave 105x6 active alongside it.
      factOn("s3", 110, 6, "2026-03-15"),
    ]);
    // 110x6 dominates 105x6, which already retired 100x5.
    expect(activeRecords(full)).toHaveLength(1);
    expect(activeRecords(full)[0].weight).toBe(110);

    // Remove the newest set: 105x6 becomes active again.
    const withoutNewest = build([
      factOn("s1", 100, 5, "2026-03-01"),
      factOn("s2", 105, 6, "2026-03-08"),
    ]);
    expect(activeRecords(withoutNewest)).toHaveLength(1);
    expect(activeRecords(withoutNewest)[0].weight).toBe(105);
    expect(activeRecords(withoutNewest)[0].retired_at).toBeNull();
  });

  it("keeps a lighter, higher-rep record when a heavier set has fewer reps", () => {
    // This is the Pareto frontier: 110x3 does not dominate 105x6, so both stay.
    const records = build([
      factOn("s1", 105, 6, "2026-03-08"),
      factOn("s2", 110, 3, "2026-03-15"),
    ]);
    expect(activeRecords(records).map((record) => record.weight)).toEqual([110, 105]);
    expect(records[1].retired_at).toBeNull();
  });
});

describe("required test 7: a backdated workout is ordered correctly", () => {
  it("sorts by workout start, not by array order (PR-9)", () => {
    // Deliberately reversed: the later session is first in the array.
    const records = build([
      factOn("later", 105, 1, "2026-03-08"),
      factOn("earlier", 100, 5, "2026-03-01"),
    ]);

    expect(records.map((record) => record.set_id)).toEqual(["earlier", "later"]);
    // 105x1 does not dominate 100x5, so both remain active.
    expect(activeRecords(records)).toHaveLength(2);
    expect(records[0].is_weight_pr).toBe(true);
    expect(records[1].is_weight_pr).toBe(true);
    expect(records[0].retired_at).toBeNull();
  });

  it("treats a backdated heavy set as the origin of the board", () => {
    // If ordering were ignored, 100x5 would be discarded as dominated by 105x5
    // and would never appear on the board at all.
    const records = build([
      factOn("newer", 105, 5, "2026-03-08"),
      factOn("older", 100, 5, "2026-03-01"),
    ]);

    expect(records).toHaveLength(2);
    expect(records[0].set_id).toBe("older");
    expect(records[0].is_weight_pr).toBe(true);
    expect(records[0].retired_at).toBe("2026-03-08T10:00:00.000Z");
    expect(records[1].set_id).toBe("newer");
    expect(activeRecords(records)).toEqual([records[1]]);
  });

  it("orders within one workout by exercise position, then set position", () => {
    const first = fact("a", 100, 5, { workoutExercisePosition: 0, setPosition: 0 });
    const second = fact("b", 100, 5, { workoutExercisePosition: 0, setPosition: 1 });
    const third = fact("c", 100, 5, { workoutExercisePosition: 1, setPosition: 0 });

    expect(compareSetFacts(first, second)).toBeLessThan(0);
    expect(compareSetFacts(second, third)).toBeLessThan(0);
    expect(compareSetFacts(third, first)).toBeGreaterThan(0);
  });

  it("lets a later set in the same workout retire an earlier one (PR-9)", () => {
    const records = build([
      fact("s1", 100, 5, { setPosition: 0 }),
      fact("s2", 100, 8, { setPosition: 1 }),
      fact("s3", 100, 6, { setPosition: 2 }),
    ]);
    // 100x8 dominates both 100x5 and 100x6.
    expect(activeRecords(records)).toHaveLength(1);
    expect(activeRecords(records)[0].reps).toBe(8);
  });
});

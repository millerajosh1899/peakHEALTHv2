import { describe, expect, it } from "vitest";
import type { SplitDay } from "@/lib/db-types";
import { computeNextDayIndex, computeNextSplitDay } from "./next-day";

/** Minimal day factory; only `id` and `position` matter to the algorithm. */
function day(id: string, position: number): SplitDay {
  return {
    id,
    user_id: "local",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    deleted_at: null, deleted: 0,
    split_id: "split-1",
    name: `Day ${id}`,
    position,
    muscle_group_ids: [],
  };
}

const PUSH = day("push", 0);
const PULL = day("pull", 1);
const LEGS = day("legs", 2);
const DAYS = [PUSH, PULL, LEGS];

describe("computeNextDayIndex (§8.4)", () => {
  it("uses the first day when there is no history", () => {
    expect(computeNextDayIndex(DAYS, [])).toBe(0);
    expect(computeNextSplitDay(DAYS, [])).toBe(PUSH);
  });

  it("advances to the day after the most recent completed workout", () => {
    const index = computeNextDayIndex(DAYS, [
      { split_day_id: PUSH.id, started_at: "2026-03-01T10:00:00.000Z" },
    ]);
    expect(index).toBe(1);
    expect(computeNextSplitDay(DAYS, [
      { split_day_id: PUSH.id, started_at: "2026-03-01T10:00:00.000Z" },
    ])).toBe(PULL);
  });

  it("wraps around from the last day back to the first", () => {
    expect(
      computeNextDayIndex(DAYS, [
        { split_day_id: LEGS.id, started_at: "2026-03-01T10:00:00.000Z" },
      ]),
    ).toBe(0);
  });

  it("uses the MOST RECENT workout, not the first in the list", () => {
    // Deliberately out of order: the legs session is the newest.
    const index = computeNextDayIndex(DAYS, [
      { split_day_id: PUSH.id, started_at: "2026-03-01T10:00:00.000Z" },
      { split_day_id: LEGS.id, started_at: "2026-03-08T10:00:00.000Z" },
      { split_day_id: PULL.id, started_at: "2026-03-04T10:00:00.000Z" },
    ]);
    // After legs comes push.
    expect(index).toBe(0);
  });

  it("ignores workouts with no gym-day link or a foreign split day", () => {
    const index = computeNextDayIndex(DAYS, [
      { split_day_id: null, started_at: "2026-03-20T10:00:00.000Z" },
      { split_day_id: "some-other-splits-day", started_at: "2026-03-21T10:00:00.000Z" },
      { split_day_id: PULL.id, started_at: "2026-03-02T10:00:00.000Z" },
    ]);
    // Only the pull workout counts, so legs is next.
    expect(index).toBe(2);
  });

  it("returns -1 / undefined for a split with no days", () => {
    expect(computeNextDayIndex([], [])).toBe(-1);
    expect(computeNextSplitDay([], [])).toBeUndefined();
  });

  it("falls back to the first day if the stored id is no longer in the split", () => {
    const index = computeNextDayIndex(DAYS, [
      { split_day_id: "deleted-day", started_at: "2026-03-01T10:00:00.000Z" },
    ]);
    expect(index).toBe(0);
  });

  it("handles a single-day split by always returning that day", () => {
    const solo = [PUSH];
    expect(computeNextDayIndex(solo, [])).toBe(0);
    expect(
      computeNextDayIndex(solo, [
        { split_day_id: PUSH.id, started_at: "2026-03-01T10:00:00.000Z" },
      ]),
    ).toBe(0);
  });
});

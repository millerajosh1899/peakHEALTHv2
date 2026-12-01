import { describe, expect, it } from "vitest";
import type { WorkoutSet } from "../db-types";
import { fromServerRow, toServerRow } from "./rowMapping";

/**
 * Rows already use the server's column names, so mapping is (almost) identity.
 * The one real job is `deleted`: it powers the index every live-row query uses,
 * so it must survive a round trip even when the wire does not carry it.
 */
function set(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: "s-1",
    user_id: "local",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    deleted_at: null,
    deleted: 0,
    workout_exercise_id: "we-1",
    position: 0,
    set_type_id: "st-1",
    weight: 225,
    reps: 5,
    duration_seconds: null,
    distance: null,
    speed: null,
    completed: true,
    completed_at: "2026-01-01T00:10:00.000Z",
    plate_config: { bar: 45, mode: "per_side", plates: { "45": 2 } },
    ...overrides,
  };
}

describe("toServerRow", () => {
  it("sends the full row, including the app's `deleted` flag and JSON fields", () => {
    const row = set();

    expect(toServerRow(row)).toEqual(row);
    expect(toServerRow(row).plate_config).toEqual({
      bar: 45,
      mode: "per_side",
      plates: { "45": 2 },
    });
  });

  it("returns a copy, so a queued row cannot be mutated after the fact", () => {
    const row = set();
    const mapped = toServerRow(row);

    mapped.weight = 999;

    expect(row.weight).toBe(225);
  });
});

describe("fromServerRow", () => {
  it("keeps the `deleted` flag when the server sends it", () => {
    expect(fromServerRow({ ...set(), deleted: 1 }).deleted).toBe(1);
  });

  it("derives `deleted` from `deleted_at` when the flag is missing", () => {
    const row: Record<string, unknown> = { ...set() };
    delete row.deleted;

    expect(fromServerRow({ ...row, deleted_at: null }).deleted).toBe(0);
    expect(fromServerRow({ ...row, deleted_at: "2026-01-03T00:00:00.000Z" }).deleted).toBe(1);
  });

  it("derives `deleted` when the wire sends something that is not 0 or 1", () => {
    expect(
      fromServerRow({ ...set(), deleted: "1", deleted_at: null }).deleted,
    ).toBe(0);
  });

  it("treats a row with no `deleted_at` as live and keeps its other columns", () => {
    const mapped = fromServerRow({ id: "s-1", weight: 225 });

    expect(mapped.deleted_at).toBeNull();
    expect(mapped.deleted).toBe(0);
    expect(mapped.weight).toBe(225);
  });
});

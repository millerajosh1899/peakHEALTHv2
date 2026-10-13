import { describe, expect, it } from "vitest";
import { computeStreak } from "./streak";

describe("computeStreak (AD-11)", () => {
  it("is 0 with no workouts", () => {
    expect(computeStreak([], "2026-03-04")).toBe(0);
  });

  it("counts a single day", () => {
    expect(computeStreak(["2026-03-04"], "2026-03-04")).toBe(1);
  });

  it("counts consecutive days back from today", () => {
    expect(
      computeStreak(["2026-03-02", "2026-03-03", "2026-03-04"], "2026-03-04"),
    ).toBe(3);
  });

  it("does not break when today has no workout yet", () => {
    // The day is not over, so a streak through yesterday is still alive.
    expect(computeStreak(["2026-03-02", "2026-03-03"], "2026-03-04")).toBe(2);
  });

  it("starts from yesterday when today has no workout", () => {
    expect(computeStreak(["2026-03-03"], "2026-03-04")).toBe(1);
  });

  it("is 0 when neither today nor yesterday has a workout", () => {
    expect(computeStreak(["2026-03-01", "2026-03-02"], "2026-03-04")).toBe(0);
  });

  it("stops at the first gap", () => {
    // 03-04, 03-03 present; 03-02 missing breaks it.
    expect(
      computeStreak(["2026-02-28", "2026-03-01", "2026-03-03", "2026-03-04"], "2026-03-04"),
    ).toBe(2);
  });

  it("ignores duplicate day keys", () => {
    expect(computeStreak(["2026-03-04", "2026-03-04", "2026-03-03"], "2026-03-04")).toBe(2);
  });

  it("crosses a month boundary", () => {
    expect(
      computeStreak(["2026-02-27", "2026-02-28", "2026-03-01"], "2026-03-01"),
    ).toBe(3);
  });

  it("crosses a year boundary", () => {
    expect(computeStreak(["2025-12-31", "2026-01-01"], "2026-01-01")).toBe(2);
  });

  it("handles a long streak without looping forever", () => {
    const days = Array.from({ length: 60 }, (_, index) => {
      const date = new Date(2026, 2, 4);
      date.setDate(date.getDate() - index);
      return date.toISOString().slice(0, 10);
    });
    expect(computeStreak(days, "2026-03-04")).toBe(60);
  });

  it("ignores days in the future", () => {
    expect(computeStreak(["2026-03-04", "2026-03-05"], "2026-03-04")).toBe(1);
  });
});

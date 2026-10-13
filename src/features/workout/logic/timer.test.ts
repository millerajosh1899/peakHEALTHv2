import { describe, expect, it } from "vitest";
import { elapsedSeconds } from "./timer";

const BASE = {
  started_at: "2026-03-04T18:00:00.000Z",
  paused_at: null,
  paused_total_seconds: 0,
};

describe("elapsedSeconds", () => {
  it("counts from started_at to now when running", () => {
    const now = new Date("2026-03-04T18:01:30.000Z");
    expect(elapsedSeconds(BASE, now)).toBe(90);
  });

  it("freezes at paused_at while paused", () => {
    const paused = { ...BASE, paused_at: "2026-03-04T18:00:45.000Z" };
    // `now` moves on, but the paused workout must not.
    expect(elapsedSeconds(paused, new Date("2026-03-04T19:00:00.000Z"))).toBe(45);
  });

  it("subtracts accumulated pause time after resuming", () => {
    const resumed = { ...BASE, paused_total_seconds: 120 };
    expect(elapsedSeconds(resumed, new Date("2026-03-04T18:05:00.000Z"))).toBe(180);
  });

  it("never returns a negative value", () => {
    const skewed = { ...BASE, paused_total_seconds: 9999 };
    expect(elapsedSeconds(skewed, new Date("2026-03-04T18:01:00.000Z"))).toBe(0);
  });

  it("floors partial seconds so the display only counts whole seconds", () => {
    const now = new Date("2026-03-04T18:00:02.750Z");
    expect(elapsedSeconds(BASE, now)).toBe(2);
  });

  it("survives an app kill: elapsed is a function of stored timestamps only", () => {
    // Same inputs, evaluated much later, produce a later value — no ticking
    // state was persisted in between.
    const early = elapsedSeconds(BASE, new Date("2026-03-04T18:10:00.000Z"));
    const late = elapsedSeconds(BASE, new Date("2026-03-04T18:20:00.000Z"));
    expect(early).toBe(600);
    expect(late).toBe(1200);
  });
});

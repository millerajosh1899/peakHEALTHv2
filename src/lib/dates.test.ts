import { format, parseISO } from "date-fns";
import { describe, expect, it } from "vitest";
import { localDayKey, localMonthKey } from "./dates";

/**
 * `localDayKey` and `localMonthKey` are hand-rolled from the local date getters
 * instead of calling date-fns `format`, because `format` rebuilds its formatter
 * on every call and these run once per set on the analytics page.
 *
 * These tests pin the replacement to date-fns's output, so the optimisation can
 * never quietly change what a "day" or a "month" means. If date-fns and the
 * hand-rolled version ever disagree, this fails.
 */

/** Dates chosen to cover single-digit padding, year boundaries and DST changes. */
const INSTANTS = [
  "2026-01-01T00:00:00.000Z",
  "2026-01-09T23:59:59.999Z",
  "2026-02-28T12:00:00.000Z",
  "2026-03-08T07:30:00.000Z", // US DST spring forward
  "2026-03-08T09:30:00.000Z",
  "2026-07-04T04:05:06.000Z",
  "2026-09-30T18:45:00.000Z",
  "2026-11-01T05:30:00.000Z", // US DST fall back
  "2026-11-01T06:30:00.000Z",
  "2026-12-31T23:00:00.000Z",
  "2027-01-01T00:30:00.000Z",
  "2026-08-02T12:00:00.000Z",
  "2026-08-02T23:00:00.000Z",
  "2026-08-03T01:00:00.000Z",
];

describe("localDayKey", () => {
  it("matches date-fns `yyyy-MM-dd` for every instant", () => {
    for (const iso of INSTANTS) {
      expect(localDayKey(iso)).toBe(format(parseISO(iso), "yyyy-MM-dd"));
    }
  });

  it("zero-pads single-digit months and days", () => {
    expect(localDayKey("2026-01-09T12:00:00.000Z")).toBe(
      format(parseISO("2026-01-09T12:00:00.000Z"), "yyyy-MM-dd"),
    );
    expect(localDayKey("2026-01-09T12:00:00.000Z")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("accepts a Date as well as a string", () => {
    const date = parseISO("2026-03-04T15:00:00.000Z");
    expect(localDayKey(date)).toBe(format(date, "yyyy-MM-dd"));
  });

  it("gives the same key to two instants on the same local day", () => {
    // 00:30 and 23:00 local on 2026-08-02.
    expect(localDayKey("2026-08-02T12:00:00.000Z")).toBe(
      localDayKey("2026-08-02T23:00:00.000Z"),
    );
  });

  it("uses the local day, so an instant can differ from its UTC day", () => {
    const iso = "2026-12-31T23:00:00.000Z";
    // Whichever side of UTC midnight this lands on locally, it must agree with
    // date-fns's local formatting rather than the ISO string's own date part.
    expect(localDayKey(iso)).toBe(format(parseISO(iso), "yyyy-MM-dd"));
  });
});

describe("localMonthKey", () => {
  it("matches date-fns `yyyy-MM` for every instant", () => {
    for (const iso of INSTANTS) {
      expect(localMonthKey(iso)).toBe(format(parseISO(iso), "yyyy-MM"));
    }
  });

  it("zero-pads single-digit months", () => {
    expect(localMonthKey("2026-01-15T12:00:00.000Z")).toMatch(/^\d{4}-\d{2}$/);
  });

  it("accepts a Date as well as a string", () => {
    const date = parseISO("2026-09-30T18:45:00.000Z");
    expect(localMonthKey(date)).toBe(format(date, "yyyy-MM"));
  });

  it("is the day key's first seven characters", () => {
    for (const iso of INSTANTS) {
      expect(localDayKey(iso).slice(0, 7)).toBe(localMonthKey(iso));
    }
  });
});

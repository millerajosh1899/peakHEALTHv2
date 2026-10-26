import {
  differenceInCalendarDays,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
  subYears,
} from "date-fns";
import { describe, expect, it } from "vitest";
import {
  calendarDaysBetween,
  formatDateMedium,
  formatDateShort,
  formatMonthDay,
  formatMonthYear,
  formatTimeOfDay,
  localDayKey,
  localMonthKey,
  parseDayKey,
  startOfLocalMonth,
  startOfLocalYear,
  startOfWeekMonday,
  subtractDays,
  subtractMonths,
  subtractYears,
} from "./dates";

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

describe("date arithmetic", () => {
  it("calendarDaysBetween matches differenceInCalendarDays", () => {
    for (const a of INSTANTS) {
      for (const b of INSTANTS) {
        expect(calendarDaysBetween(a, b)).toBe(
          differenceInCalendarDays(parseISO(b), parseISO(a)),
        );
      }
    }
  });

  it("subtractDays / subtractMonths / subtractYears match date-fns", () => {
    for (const iso of INSTANTS) {
      expect(localDayKey(subtractDays(iso, 28))).toBe(format(subDays(parseISO(iso), 28), "yyyy-MM-dd"));
      expect(localDayKey(subtractMonths(iso, 6))).toBe(
        format(subMonths(parseISO(iso), 6), "yyyy-MM-dd"),
      );
      expect(localDayKey(subtractYears(iso, 1))).toBe(
        format(subYears(parseISO(iso), 1), "yyyy-MM-dd"),
      );
    }
  });

  it("clamps the day when subtracting months, matching date-fns", () => {
    // Jan 31 minus one month must be Dec 31, not an overflow into January.
    const iso = "2026-01-31T12:00:00.000Z";
    expect(localDayKey(subtractMonths(iso, 1))).toBe(format(subMonths(parseISO(iso), 1), "yyyy-MM-dd"));
  });

  it("startOfWeekMonday matches date-fns weekStartsOn 1", () => {
    for (const iso of INSTANTS) {
      expect(localDayKey(startOfWeekMonday(iso))).toBe(
        format(startOfWeek(parseISO(iso), { weekStartsOn: 1 }), "yyyy-MM-dd"),
      );
    }
  });

  it("startOfLocalMonth / startOfLocalYear match date-fns", () => {
    for (const iso of INSTANTS) {
      expect(localDayKey(startOfLocalMonth(iso))).toBe(
        format(startOfMonth(parseISO(iso)), "yyyy-MM-dd"),
      );
      expect(localDayKey(startOfLocalYear(iso))).toBe(
        format(startOfYear(parseISO(iso)), "yyyy-MM-dd"),
      );
    }
  });

  it("parseDayKey treats a date-only string as local midnight", () => {
    // `new Date("2026-07-26")` would be UTC midnight; this must be local.
    const day = parseDayKey("2026-07-26");
    expect(day.getFullYear()).toBe(2026);
    expect(day.getMonth()).toBe(6);
    expect(day.getDate()).toBe(26);
    expect(day.getHours()).toBe(0);
    expect(localDayKey(day)).toBe("2026-07-26");
  });
});

describe("display formatters", () => {
  it("match date-fns default locale", () => {
    for (const iso of INSTANTS) {
      const date = parseISO(iso);
      expect(formatMonthDay(iso)).toBe(format(date, "M/d"));
      expect(formatDateMedium(iso)).toBe(format(date, "MMM d, yyyy"));
      expect(formatDateShort(iso)).toBe(format(date, "EEE, MMM d"));
      expect(formatTimeOfDay(iso)).toBe(format(date, "h:mm a"));
    }
  });
});

describe("formatMonthYear", () => {
  it("renders a `yyyy-MM` key as a full month name plus year", () => {
    expect(formatMonthYear("2026-01")).toBe("January 2026");
    expect(formatMonthYear("2026-12")).toBe("December 2026");
    expect(formatMonthYear("2027-06")).toBe("June 2027");
  });

  it("matches date-fns `MMMM yyyy` for every local month key", () => {
    for (const iso of INSTANTS) {
      expect(formatMonthYear(localMonthKey(iso))).toBe(format(parseISO(iso), "MMMM yyyy"));
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  bodyWeightEntriesInRange,
  bodyWeightPointsInRange,
  buildBodyWeightSeries,
  changeFromSevenDaysAgo,
  latestPoint,
} from "./body-weight";

/** Noon **local** on a date, so day grouping is timezone-independent. */
function noon(year: number, month: number, day: number, hour = 12): string {
  return new Date(year, month - 1, day, hour, 0, 0).toISOString();
}

describe("bodyWeightEntriesInRange (§7.8 A8 table)", () => {
  const entries = [
    { id: "a", measuredAt: noon(2026, 3, 1), weight: 181 },
    { id: "b", measuredAt: noon(2026, 3, 5), weight: 180 },
    { id: "c", measuredAt: noon(2026, 3, 9), weight: 179 },
  ];

  it("keeps the records inside the range, with their ids", () => {
    const kept = bodyWeightEntriesInRange(entries, { from: "2026-03-03", to: "2026-03-07" });

    expect(kept.map((entry) => entry.id)).toEqual(["b"]);
    expect(kept[0].measuredAt).toBe(entries[1].measuredAt);
  });

  it("keeps everything when the range is open at both ends", () => {
    expect(bodyWeightEntriesInRange(entries, { from: null, to: null })).toHaveLength(3);
  });
});

describe("buildBodyWeightSeries (§7.8 A8)", () => {
  it("averages multiple entries on the same local day", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 4, 7), weight: 180 },
      { measuredAt: noon(2026, 3, 4, 20), weight: 182 },
    ]);

    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({ day: "2026-03-04", weight: 181, entries: 2 });
  });

  it("keeps one point per day, in chronological order", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 10), weight: 179 },
      { measuredAt: noon(2026, 3, 4), weight: 181 },
      { measuredAt: noon(2026, 3, 7), weight: 180 },
    ]);

    expect(series.map((point) => point.day)).toEqual(["2026-03-04", "2026-03-07", "2026-03-10"]);
  });

  it("computes the rolling average over the day and the previous 6 days with data", () => {
    // Days 1..8, each 1 lb lighter. On day 8 the window is days 2..8 (7 days).
    const entries = Array.from({ length: 8 }, (_, index) => ({
      measuredAt: noon(2026, 3, index + 1),
      weight: 190 - index,
    }));
    const series = buildBodyWeightSeries(entries);

    // Day 7 window = days 1..7 => mean(190..184) = 187
    const day7 = series.find((point) => point.day === "2026-03-07");
    expect(day7?.average).toBe(187);

    // Day 8 window = days 2..8 => mean(189..183) = 186
    const day8 = series.find((point) => point.day === "2026-03-08");
    expect(day8?.average).toBe(186);
  });

  it("uses a shorter window when fewer than 7 days exist", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 200 },
      { measuredAt: noon(2026, 3, 2), weight: 190 },
    ]);
    expect(series[0].average).toBe(200);
    expect(series[1].average).toBe(195);
  });

  it("does not let a gap drag the average toward zero", () => {
    // Only two days have data, 3 weeks apart. The window for day 22 contains only
    // day 22 itself, because day 1 is outside [d-6, d].
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 200 },
      { measuredAt: noon(2026, 3, 22), weight: 180 },
    ]);
    const last = series[1];
    expect(last.day).toBe("2026-03-22");
    expect(last.average).toBe(180);
  });

  it("returns an empty series for no entries", () => {
    expect(buildBodyWeightSeries([])).toEqual([]);
  });
});

describe("changeFromSevenDaysAgo", () => {
  it("measures the change against the entry closest to 7 days earlier", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 185 },
      { measuredAt: noon(2026, 3, 8), weight: 183 },
    ]);
    expect(changeFromSevenDaysAgo(series)).toBe(-2);
  });

  it("uses the most recent point at or before the cutoff", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 190 },
      { measuredAt: noon(2026, 3, 2), weight: 185 },
      { measuredAt: noon(2026, 3, 10), weight: 180 },
    ]);
    // Cutoff for 03-10 is 03-03, so the 03-02 point (185) is the baseline.
    expect(changeFromSevenDaysAgo(series)).toBe(-5);
  });

  it("returns null when there is nothing to compare against", () => {
    const series = buildBodyWeightSeries([{ measuredAt: noon(2026, 3, 4), weight: 180 }]);
    expect(changeFromSevenDaysAgo(series)).toBeNull();
  });

  it("returns null for an empty series", () => {
    expect(changeFromSevenDaysAgo([])).toBeNull();
  });

  it("reports a gain as positive", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 180 },
      { measuredAt: noon(2026, 3, 8), weight: 184 },
    ]);
    expect(changeFromSevenDaysAgo(series)).toBe(4);
  });
});

describe("bodyWeightPointsInRange", () => {
  const series = buildBodyWeightSeries([
    { measuredAt: noon(2026, 3, 1), weight: 185 },
    { measuredAt: noon(2026, 3, 10), weight: 183 },
    { measuredAt: noon(2026, 3, 20), weight: 181 },
  ]);

  it("keeps only the days inside the inclusive bounds", () => {
    const sliced = bodyWeightPointsInRange(series, {
      from: "2026-03-05",
      to: "2026-03-15",
    });
    expect(sliced.map((point) => point.day)).toEqual(["2026-03-10"]);
  });

  it("keeps an open lower bound", () => {
    const sliced = bodyWeightPointsInRange(series, { from: null, to: "2026-03-10" });
    expect(sliced.map((point) => point.day)).toEqual(["2026-03-01", "2026-03-10"]);
  });

  it("keeps everything for an all-time range", () => {
    expect(bodyWeightPointsInRange(series, { from: null, to: null })).toEqual(series);
  });

  it("keeps the full 7-day window of the first day in range", () => {
    // 03-10's window (03-04..03-10) contains no other point, but 03-01 is not in
    // range, so the point must keep its own value as the average.
    const sliced = bodyWeightPointsInRange(series, { from: "2026-03-10", to: null });
    expect(sliced[0].average).toBe(series[1].average);
  });
});

describe("latestPoint", () => {
  it("returns the newest point", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 180 },
      { measuredAt: noon(2026, 3, 8), weight: 178 },
    ]);
    expect(latestPoint(series)?.weight).toBe(178);
  });

  it("returns null for an empty series", () => {
    expect(latestPoint([])).toBeNull();
  });
});

describe("changeFromSevenDaysAgo on the average series", () => {
  it("measures the change of the 7-day average when asked", () => {
    const series = buildBodyWeightSeries([
      { measuredAt: noon(2026, 3, 1), weight: 190 },
      { measuredAt: noon(2026, 3, 2), weight: 188 },
      { measuredAt: noon(2026, 3, 8), weight: 180 },
    ]);
    // Weight basis: 03-08 vs the 03-01 point (190) = -10.
    expect(changeFromSevenDaysAgo(series, "2026-03-08")).toBe(-10);
    // Average basis: 03-08 avg (184) vs the 03-01 avg (190) = -6.
    expect(changeFromSevenDaysAgo(series, "2026-03-08", "average")).toBe(-6);
  });
});

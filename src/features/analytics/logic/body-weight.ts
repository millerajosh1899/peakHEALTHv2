/**
 * A8 Body Weight Trend (§7.8). **Pure**: no React, no database, no clock.
 *
 * "**7-day rolling average:** first average multiple entries on the same local
 *  day into a daily mean. For each day *d* with data,
 *  `avg = mean(daily means for days in [d−6, d])`."
 *
 * Note the second sentence: the window only averages days that **have** data, so
 * a gap does not drag the average toward zero.
 */
import { localDayKey, parseDayKey, subtractDays } from "@/lib/dates";
import type { DayRange } from "./date-range";
import { round2 } from "./flatten";

export interface BodyWeightEntry {
  measuredAt: string;
  weight: number;
}

/**
 * One weigh-in as the analytics page carries it. The id is kept so the A8 table
 * can edit or delete the record itself, not just the day it belongs to.
 */
export interface WeightEntry extends BodyWeightEntry {
  id: string;
}

export interface BodyWeightPoint {
  /** Local day key, `yyyy-MM-dd`. */
  day: string;
  /** Mean of every entry recorded on that day. */
  weight: number;
  /** Rolling average over that day and the previous 6 days with data. */
  average: number;
  /** How many entries were averaged for `weight`. */
  entries: number;
}

/** What the trend chart draws: the weigh-ins themselves, or their rolling mean. */
export type BodyWeightMode = "actual" | "average";

export const BODY_WEIGHT_MODE_OPTIONS: ReadonlyArray<{
  value: BodyWeightMode;
  label: string;
}> = [
  { value: "actual", label: "Actual" },
  { value: "average", label: "7-day average" },
];

const dayKey = (iso: string) => localDayKey(iso);

/**
 * Collapse entries into per-day points with a 7-day rolling average.
 * Returns points in chronological order.
 */
export function buildBodyWeightSeries(entries: BodyWeightEntry[]): BodyWeightPoint[] {
  // 1. Average multiple entries on the same local day.
  const byDay = new Map<string, number[]>();
  for (const entry of entries) {
    const key = dayKey(entry.measuredAt);
    const list = byDay.get(key) ?? [];
    list.push(entry.weight);
    byDay.set(key, list);
  }

  const days = [...byDay.keys()].sort();

  // 2. For each day with data, average the daily means in [d-6, d].
  return days.map((day) => {
    const dailyMeans = byDay.get(day) as number[];
    const weight = round2(
      dailyMeans.reduce((total, value) => total + value, 0) / dailyMeans.length,
    );

    const windowStart = localDayKey(subtractDays(parseDayKey(day), 6));
    const windowMeans = days
      .filter((candidate) => candidate >= windowStart && candidate <= day)
      .map((candidate) => {
        const values = byDay.get(candidate) as number[];
        return values.reduce((total, value) => total + value, 0) / values.length;
      });

    const average = round2(
      windowMeans.reduce((total, value) => total + value, 0) / windowMeans.length,
    );

    return { day, weight, average, entries: dailyMeans.length };
  });
}

/**
 * Keep the points whose local day falls inside an inclusive range.
 *
 * The series is built from **every** entry and then sliced, so the first point
 * inside the range still averages the six days before it. Filtering the entries
 * first would make the range's first days show a short-window average.
 */
export function bodyWeightPointsInRange(
  points: BodyWeightPoint[],
  range: DayRange,
): BodyWeightPoint[] {
  return points.filter((point) => {
    if (range.from && point.day < range.from) return false;
    if (range.to && point.day > range.to) return false;
    return true;
  });
}

/**
 * The weigh-ins whose local day falls inside an inclusive range.
 *
 * Unlike `bodyWeightPointsInRange` this keeps each entry, with its id, so the
 * table can act on a record. The average still comes from the full series.
 */
export function bodyWeightEntriesInRange(
  entries: WeightEntry[],
  range: DayRange,
): WeightEntry[] {
  return entries.filter((entry) => {
    const day = dayKey(entry.measuredAt);
    if (range.from && day < range.from) return false;
    if (range.to && day > range.to) return false;
    return true;
  });
}

/**
 * Change since the entry closest to 7 days before `latestDay`.
 *
 * Used by the dashboard's Body Weight tile ("latest value with the change from
 * 7 days ago"). Returns null when there is nothing to compare against.
 *
 * `key` picks which series the change is measured on, so the analytics card can
 * show the change of the 7-day average when that is what it draws.
 */
export function changeFromSevenDaysAgo(
  series: BodyWeightPoint[],
  latestDay?: string,
  key: "weight" | "average" = "weight",
): number | null {
  if (series.length === 0) return null;

  const last = latestDay
    ? (series.find((point) => point.day === latestDay) ?? series[series.length - 1])
    : series[series.length - 1];

  const cutoff = localDayKey(subtractDays(parseDayKey(last.day), 7));
  // The most recent point at or before the cutoff.
  const baseline = [...series].reverse().find((point) => point.day <= cutoff);

  if (!baseline) return null;
  return round2(last[key] - baseline[key]);
}

/** The most recent point, or null for an empty series. */
export function latestPoint(series: BodyWeightPoint[]): BodyWeightPoint | null {
  return series.length > 0 ? series[series.length - 1] : null;
}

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
import { format, parseISO, subDays } from "date-fns";
import { round2 } from "./flatten";

export interface BodyWeightEntry {
  measuredAt: string;
  weight: number;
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

const dayKey = (iso: string) => format(parseISO(iso), "yyyy-MM-dd");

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

    const windowStart = format(subDays(parseISO(day), 6), "yyyy-MM-dd");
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
 * Change since the entry closest to 7 days before `latestDay`.
 *
 * Used by the dashboard's Body Weight tile ("latest value with the change from
 * 7 days ago"). Returns null when there is nothing to compare against.
 */
export function changeFromSevenDaysAgo(
  series: BodyWeightPoint[],
  latestDay?: string,
): number | null {
  if (series.length === 0) return null;

  const last = latestDay
    ? (series.find((point) => point.day === latestDay) ?? series[series.length - 1])
    : series[series.length - 1];

  const cutoff = format(subDays(parseISO(last.day), 7), "yyyy-MM-dd");
  // The most recent point at or before the cutoff.
  const baseline = [...series].reverse().find((point) => point.day <= cutoff);

  if (!baseline) return null;
  return round2(last.weight - baseline.weight);
}

/** The most recent point, or null for an empty series. */
export function latestPoint(series: BodyWeightPoint[]): BodyWeightPoint | null {
  return series.length > 0 ? series[series.length - 1] : null;
}

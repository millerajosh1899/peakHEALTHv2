/**
 * Date-range presets for the analytics filter bars (§7.8).
 *
 * "Date range presets: 4W, 12W, 6M, YTD, 1Y, All, Custom."
 *
 * Pure: the caller supplies today's local day key, so this never reads a clock.
 */
import { format, parseISO, subDays, subMonths, subYears } from "date-fns";

export type RangePreset = "4W" | "12W" | "6M" | "YTD" | "1Y" | "All" | "Custom";

export const RANGE_PRESETS: RangePreset[] = ["4W", "12W", "6M", "YTD", "1Y", "All"];

export interface DayRange {
  /** Inclusive local day, or null for "no lower bound". */
  from: string | null;
  /** Inclusive local day, or null for "no upper bound". */
  to: string | null;
}

const key = (date: Date) => format(date, "yyyy-MM-dd");

/** Resolve a preset to an inclusive local-day range, ending today. */
export function presetRange(preset: RangePreset, today: string): DayRange {
  const anchor = parseISO(today);

  switch (preset) {
    case "4W":
      return { from: key(subDays(anchor, 28)), to: today };
    case "12W":
      return { from: key(subDays(anchor, 84)), to: today };
    case "6M":
      return { from: key(subMonths(anchor, 6)), to: today };
    case "YTD":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "1Y":
      return { from: key(subYears(anchor, 1)), to: today };
    case "All":
    case "Custom":
    default:
      return { from: null, to: null };
  }
}

/** True when a range has no bounds at all. */
export function isAllTime(range: DayRange): boolean {
  return range.from === null && range.to === null;
}

/** A short human label for a range, used in the dashboard subtitle. */
export function describeRange(range: DayRange): string {
  if (isAllTime(range)) return "All time";
  if (range.from && range.to) return `${range.from} → ${range.to}`;
  if (range.from) return `Since ${range.from}`;
  return `Up to ${range.to}`;
}

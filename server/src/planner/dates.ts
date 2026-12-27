/** Small pure date helpers. All planner dates are `YYYY-MM-DD` strings. */

const DAY_MS = 86_400_000;

export function toDateOnly(value: string): string {
  return value.slice(0, 10);
}

export function parseDateMs(value: string): number {
  const date = value.length <= 10 ? `${value}T00:00:00.000Z` : value;
  return new Date(date).getTime();
}

/** Whole days from `date` to `today`; never negative. */
export function daysBetween(today: string, date: string): number {
  const diff = Math.floor((parseDateMs(toDateOnly(today)) - parseDateMs(toDateOnly(date))) / DAY_MS);
  return Math.max(0, diff);
}

/** 0 = Sunday … 6 = Saturday, in UTC (dates are plain calendar days). */
export function weekdayOf(date: string): number {
  return new Date(`${toDateOnly(date)}T00:00:00.000Z`).getUTCDay();
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? null;
  const low = sorted[middle - 1] ?? 0;
  const high = sorted[middle] ?? 0;
  return (low + high) / 2;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function roundTo(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

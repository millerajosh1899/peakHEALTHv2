/**
 * AD-8 — Time.
 *
 * Timestamps are stored as ISO UTC strings. Every *calendar* concept (streaks,
 * "this month", grouping history by month, the 7-day rolling average) is computed
 * in the **device's local time zone**, which is what these helpers exist to make
 * explicit.
 *
 * All arithmetic is native `Date`. date-fns was dropped as a runtime dependency:
 * its `format` rebuilds the formatter on every call and `flattenSets` calls these
 * once per set. `dates.test.ts` pins every function here to date-fns's output
 * (kept as a dev dependency for that comparison), so a time-zone or DST edge case
 * cannot slip through silently.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const pad2 = (value: number) => (value < 10 ? "0" : "") + value;

/** A stored timestamp is ISO UTC, so `new Date` parses it exactly. */
function toDate(input: Date | string): Date {
  return typeof input === "string" ? new Date(input) : input;
}

/** Current instant as an ISO UTC string. */
export function nowIso(): string {
  return new Date().toISOString();
}

/** Serialize a Date to the canonical stored form (ISO UTC). */
export function toIso(date: Date): string {
  return date.toISOString();
}

/** Parse a stored ISO string back into a Date. */
export function parseIso(iso: string): Date {
  return new Date(iso);
}

/**
 * Parse a date-only `yyyy-MM-dd` key as **local** midnight.
 *
 * This is the one place where `new Date(string)` is wrong: the spec parses a
 * date-only string as UTC midnight, which in a negative-offset time zone is the
 * previous local day. Grouping keys (`fact.day`, `today`) are date-only strings
 * and must land on the intended local day.
 */
export function parseDayKey(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** The local-time start of the day containing `input`. */
export function startOfLocalDay(input: Date | string): Date {
  const date = toDate(input);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * A stable key for the *local* calendar day: `yyyy-MM-dd`.
 *
 * This is the grouping key for streaks, history months, daily body-weight
 * averages and the 7-day rolling average. Two instants that are the same local
 * day always produce the same key, even across a UTC midnight boundary.
 *
 * Hand-rolled from the local date getters rather than
 * `format(date, "yyyy-MM-dd")`. date-fns rebuilds its formatter on every call,
 * which measured ~5 µs; this is ~0.1 µs and returns the identical string. The
 * difference is invisible once, and 8,296 times per analytics section it is not.
 */
export function localDayKey(input: Date | string): string {
  const date = toDate(input);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${date.getFullYear()}-${pad2(month)}-${pad2(day)}`;
}

/** True when two instants fall on the same local calendar day. */
export function isSameLocalDay(a: Date | string, b: Date | string): boolean {
  return localDayKey(a) === localDayKey(b);
}

/** Whole local calendar days between two instants (b - a). */
export function calendarDaysBetween(a: Date | string, b: Date | string): number {
  const start = startOfLocalDay(a).getTime();
  const end = startOfLocalDay(b).getTime();
  // `round` absorbs the ±1 h DST skew in the two local midnights.
  return Math.round((end - start) / 86_400_000);
}

/** `M/D` — matches the legacy workout-title suffix format (§8.1). */
export function formatMonthDay(input: Date | string): string {
  const date = toDate(input);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** Human date for cards and headers, e.g. "Mar 4, 2026". */
export function formatDateMedium(input: Date | string): string {
  const date = toDate(input);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/**
 * `January 2026` from a `yyyy-MM` month key (see `localMonthKey`).
 *
 * The history month header (§7.7) groups by `localMonthKey`, so it formats the
 * key directly rather than round-tripping through a `Date` — that keeps the
 * month immune to time-zone or DST edge cases at the UTC midnight boundary.
 */
export function formatMonthYear(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return `${MONTHS_FULL[month - 1]} ${year}`;
}

/** Short weekday + date, e.g. "Wed, Mar 4". */
export function formatDateShort(input: Date | string): string {
  const date = toDate(input);
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** Local clock time, e.g. "6:42 PM". */
export function formatTimeOfDay(input: Date | string): string {
  const date = toDate(input);
  const hours = date.getHours() % 12 || 12;
  const suffix = date.getHours() >= 12 ? "PM" : "AM";
  return `${hours}:${pad2(date.getMinutes())} ${suffix}`;
}

/** `yyyy-MM` key used to group history by month. Same reasoning as `localDayKey`. */
export function localMonthKey(input: Date | string): string {
  const date = toDate(input);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

/** `yyyy` key, the year grain of the analytics period aggregations. */
export function localYearKey(input: Date | string): string {
  return String(toDate(input).getFullYear());
}

/** Start of the week (Monday) containing `input`, as a local-midnight Date. */
export function startOfWeekMonday(input: Date | string): Date {
  const date = startOfLocalDay(input);
  const offset = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
}

/** Start of the month containing `input`, as a local-midnight Date. */
export function startOfLocalMonth(input: Date | string): Date {
  const date = toDate(input);
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** Start of the year containing `input`, as a local-midnight Date. */
export function startOfLocalYear(input: Date | string): Date {
  return new Date(toDate(input).getFullYear(), 0, 1);
}

/** `input` minus whole calendar days. */
export function subtractDays(input: Date | string, days: number): Date {
  const date = startOfLocalDay(input);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days);
}

/** `input` minus whole months, clamping the day (Jan 31 − 1 month = Dec 31). */
export function subtractMonths(input: Date | string, months: number): Date {
  const date = startOfLocalDay(input);
  const day = date.getDate();
  const target = new Date(date.getFullYear(), date.getMonth() - months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target;
}

/** `input` minus whole years, clamping Feb 29 on non-leap years. */
export function subtractYears(input: Date | string, years: number): Date {
  const date = startOfLocalDay(input);
  const day = date.getDate();
  const target = new Date(date.getFullYear() - years, date.getMonth(), 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target;
}

/**
 * Format a duration in seconds as `H:MM:SS` (or `M:SS` under an hour).
 * `null` means the duration is unknown and is rendered as an em dash (§7.8).
 */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

/** Format `mm:ss` for cardio duration inputs. */
export function formatMmSs(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

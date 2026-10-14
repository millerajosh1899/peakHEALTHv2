/**
 * AD-8 — Time.
 *
 * Timestamps are stored as ISO UTC strings. Every *calendar* concept (streaks,
 * "this month", grouping history by month, the 7-day rolling average) is
 * computed in the **device's local time zone**, which is what these helpers
 * exist to make explicit.
 */
import { differenceInCalendarDays, format, parseISO, startOfDay } from "date-fns";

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
  return parseISO(iso);
}

/** The local-time start of the day containing `input`. */
export function startOfLocalDay(input: Date | string): Date {
  return startOfDay(typeof input === "string" ? parseISO(input) : input);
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
  const date = typeof input === "string" ? parseISO(input) : input;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${date.getFullYear()}-${month < 10 ? "0" : ""}${month}-${day < 10 ? "0" : ""}${day}`;
}

/** True when two instants fall on the same local calendar day. */
export function isSameLocalDay(a: Date | string, b: Date | string): boolean {
  return localDayKey(a) === localDayKey(b);
}

/** Whole local calendar days between two instants (b - a). */
export function calendarDaysBetween(a: Date | string, b: Date | string): number {
  return differenceInCalendarDays(
    typeof b === "string" ? parseISO(b) : b,
    typeof a === "string" ? parseISO(a) : a,
  );
}

/** `M/D` — matches the legacy workout-title suffix format (§8.1). */
export function formatMonthDay(input: Date | string): string {
  return format(typeof input === "string" ? parseISO(input) : input, "M/d");
}

/** Human date for cards and headers, e.g. "Mar 4, 2026". */
export function formatDateMedium(input: Date | string): string {
  return format(typeof input === "string" ? parseISO(input) : input, "MMM d, yyyy");
}

/** Short weekday + date, e.g. "Wed, Mar 4". */
export function formatDateShort(input: Date | string): string {
  return format(typeof input === "string" ? parseISO(input) : input, "EEE, MMM d");
}

/** Local clock time, e.g. "6:42 PM". */
export function formatTimeOfDay(input: Date | string): string {
  return format(typeof input === "string" ? parseISO(input) : input, "h:mm a");
}

/** `yyyy-MM` key used to group history by month. Same reasoning as `localDayKey`. */
export function localMonthKey(input: Date | string): string {
  const date = typeof input === "string" ? parseISO(input) : input;
  const month = date.getMonth() + 1;
  return `${date.getFullYear()}-${month < 10 ? "0" : ""}${month}`;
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

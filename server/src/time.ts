/** `YYYY-MM-DD` in `timeZone`, which is what the coach payload's `today` is. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD, so no manual padding is needed.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Midnight today in `timeZone`, as an ISO instant (for "messages today"). */
export function startOfDayInTimeZone(timeZone: string, now: Date = new Date()): string {
  // sv-SE formats as "YYYY-MM-DD HH:mm:ss"; re-reading it with the offset from
  // the zone is what `date_trunc` does on the server, but this keeps a pure
  // helper available for tests and for code that has no database at hand.
  const date = todayInTimeZone(timeZone, now);
  const offset = timeZoneOffset(timeZone, now);
  return new Date(`${date}T00:00:00${offset}`).toISOString();
}

/** Compact offset like `-05:00` for `timeZone` at `at`. */
function timeZoneOffset(timeZone: string, at: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
  }).formatToParts(at);
  const name = parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(name);
  if (!match) return "+00:00";
  const [, sign, hours, minutes] = match;
  return `${sign}${(hours ?? "0").padStart(2, "0")}:${(minutes ?? "00").padStart(2, "0")}`;
}

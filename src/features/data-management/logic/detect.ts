/**
 * Import format detection (§10.1, §10.2, §10.3). **Pure**.
 *
 * | Detected as | Signal |
 * |---|---|
 * | Legacy JSON (v1) | top-level `history` **and** `settings`, no `schemaVersion` |
 * | Export JSON (v2) | top-level `app === "peakhealth"` and `schemaVersion === 2` |
 * | Legacy CSV (v1) | first line is `BODY WEIGHT HISTORY` |
 * | Export CSV (v2) | the workout section header contains a `Workout ID` column |
 */
import type { ImportFormat } from "./types";
import { V2_CSV_FIRST_LINE } from "./v2-csv-sections";

export const V1_CSV_FIRST_LINE = "BODY WEIGHT HISTORY";
export const CSV_SECTION_MARKER = "WORKOUT LOG";
export const V2_CSV_WORKOUT_ID_COLUMN = "Workout ID";

/** Detect the format of a parsed JSON document, or null when unrecognised. */
export function detectJsonFormat(value: unknown): ImportFormat | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;

  if (record.app === "peakhealth" && record.schemaVersion === 2) return "v2-json";

  // v1 is identified by its two top-level keys and the absence of a version.
  if (
    record.schemaVersion === undefined &&
    Array.isArray(record.history) &&
    typeof record.settings === "object" &&
    record.settings !== null
  ) {
    return "v1-json";
  }

  return null;
}

/** Detect the format of a CSV document, or null when unrecognised. */
export function detectCsvFormat(text: string): ImportFormat | null {
  const trimmed = text.replace(/^\uFEFF/, "").trimStart();
  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.trim() ?? "";

  // A v2 export announces itself, so it is unambiguous even if a section is empty.
  if (firstLine === V2_CSV_FIRST_LINE) return "v2-csv";

  if (firstLine === V1_CSV_FIRST_LINE) {
    // A v1 file could still be a v2 export that kept the same opening line, so
    // check the workout header for the v2-only column.
    return hasWorkoutIdColumn(trimmed) ? "v2-csv" : "v1-csv";
  }

  // A v2 CSV with no body-weight section still starts with the workout header.
  if (hasWorkoutIdColumn(trimmed)) return "v2-csv";

  return null;
}

/** True when the header row after `WORKOUT LOG` contains a `Workout ID` column. */
export function hasWorkoutIdColumn(text: string): boolean {
  const markerIndex = text.indexOf(CSV_SECTION_MARKER);
  if (markerIndex === -1) return false;

  const after = text.slice(markerIndex + CSV_SECTION_MARKER.length);
  const headerLine = after.split(/\r?\n/).find((line) => line.trim().length > 0) ?? "";

  return splitCsvHeader(headerLine).includes(V2_CSV_WORKOUT_ID_COLUMN);
}

/**
 * Split a CSV header line into trimmed column names.
 *
 * Deliberately simple: headers never contain quoted commas, and Papa Parse does
 * the real field parsing afterwards.
 */
export function splitCsvHeader(line: string): string[] {
  return line
    .split(",")
    .map((column) => column.trim().replace(/^"|"$/g, ""));
}

/** Detect from raw text, JSON first then CSV. */
export function detectFormat(text: string): ImportFormat | null {
  const trimmed = text.replace(/^\uFEFF/, "").trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return detectJsonFormat(JSON.parse(trimmed));
    } catch {
      return null;
    }
  }
  return detectCsvFormat(trimmed);
}

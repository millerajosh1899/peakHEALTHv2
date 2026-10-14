/**
 * v1 CSV → ImportPlan (§10.2). **Pure**.
 *
 * The file has two sections separated by the line `WORKOUT LOG`, and quoted notes
 * contain real newlines, so the caller parses with Papa Parse (RFC 4180) and this
 * module only maps the resulting rows.
 */
import Papa from "papaparse";
import { CSV_SECTION_MARKER } from "./detect";
import { localNoonIso } from "./v1-json-timing";

export interface V1CsvSections {
  bodyWeight: Array<Record<string, string>>;
  workoutLog: Array<Record<string, string>>;
}

/**
 * Drop a section's human-readable title line (e.g. `BODY WEIGHT HISTORY`) so the
 * real header row is the one Papa Parse reads. Without this, `Date` would not be
 * a column at all and the whole section would map to nothing.
 */
function stripSectionTitle(input: string): string {
  const lines = input.split(/\r?\n/);
  // A header row always contains a comma; a title line never does.
  while (lines.length > 0 && !lines[0].includes(",")) lines.shift();
  return lines.join("\n");
}

/** Split the raw CSV text on the `WORKOUT LOG` marker and parse both halves. */
export function splitV1Csv(text: string): V1CsvSections {
  const cleaned = text.replace(/^\uFEFF/, "");
  const markerIndex = cleaned.indexOf(CSV_SECTION_MARKER);

  const bodyWeightText = markerIndex === -1 ? cleaned : cleaned.slice(0, markerIndex);
  const workoutText = markerIndex === -1 ? "" : cleaned.slice(markerIndex + CSV_SECTION_MARKER.length);

  const parse = (input: string) =>
    Papa.parse<Record<string, string>>(stripSectionTitle(input).trim(), {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
    }).data;

  return { bodyWeight: parse(bodyWeightText), workoutLog: parse(workoutText) };
}

/** Parse `yyyy-MM-dd` (or anything Date accepts) as a local noon timestamp. */
export function parseCsvDate(value: string): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return localNoonIso(
      Number.parseInt(match[1], 10),
      Number.parseInt(match[2], 10),
      Number.parseInt(match[3], 10),
    );
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** §10.2: literal `\n` in a note becomes a real newline. */
export function normalizeCsvNote(value: string | undefined): string {
  return (value ?? "").replace(/\\n/g, "\n").trim();
}

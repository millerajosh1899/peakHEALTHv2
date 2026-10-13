/**
 * v1 CSV body-weight section (§10.2). **Pure**.
 */
import type { BodyWeight } from "@/lib/db-types";
import { newRow } from "@/lib/row";
import { localDayKey } from "@/lib/dates";
import { parseCsvDate } from "./v1-csv-parse";
import type { ExistingRows, ImportReport, ImportStrategy } from "./types";

function numberOrNull(value: string | undefined): number | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Body weight rows → `body_weights`.
 *
 * §10.2: `measured_at` is 12:00 local plus the row's index within its date, which
 * preserves the ordering of several entries logged on one day. The 7-Day Average
 * column is ignored because we recompute it (§10).
 */
export function mapCsvBodyWeights(
  rows: Array<Record<string, string>>,
  existing: ExistingRows,
  strategy: ImportStrategy,
  report: ImportReport,
): BodyWeight[] {
  const result: BodyWeight[] = [];
  const seenPerDate = new Map<string, number>();

  // §10.2 merge-mode dedupe: same date and same weight.
  const existingKeys = new Set(
    (existing.bodyWeights ?? []).map(
      (entry) => `${localDayKey(entry.measured_at)}|${entry.weight}`,
    ),
  );

  for (const row of rows) {
    const dateIso = parseCsvDate((row.Date ?? "").trim());
    const weight = numberOrNull(row.Weight);

    if (!dateIso || weight === null || weight <= 0) {
      if (dateIso || row.Weight) {
        report.skipped.push(`Body weight row skipped: ${JSON.stringify(row)}`);
      }
      continue;
    }

    const day = localDayKey(dateIso);
    if (strategy === "merge" && existingKeys.has(`${day}|${weight}`)) continue;

    const offset = seenPerDate.get(day) ?? 0;
    seenPerDate.set(day, offset + 1);

    const at = new Date(dateIso);
    at.setMinutes(at.getMinutes() + offset);

    const base = newRow();
    result.push({ ...base, measured_at: at.toISOString(), weight } as BodyWeight);
  }

  return result;
}

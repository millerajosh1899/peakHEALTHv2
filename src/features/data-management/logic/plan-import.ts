/**
 * Import entry point (§10). Detects the format and routes to the right mapper.
 *
 * Everything upstream of this is pure, so a failed import costs nothing: the
 * caller gets either a plan to preview or a message to show.
 */
import { detectFormat } from "./detect";
import type { ExistingRows, ImportPlan, ImportStrategy } from "./types";
import { importV1Csv } from "./v1-csv";
import { splitV1Csv } from "./v1-csv-parse";
import { importV1Json } from "./v1-json";
import { importV2Csv } from "./v2-csv-import";
import { importV2Json } from "./v2-json-import";

/** §12.7: refuse anything larger, rather than hanging the tab. */
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

export type PlanResult =
  | { ok: true; plan: ImportPlan }
  | { ok: false; error: string };

/** Human label for the preview, e.g. "Legacy JSON (v1)". */
export function formatLabel(format: ImportPlan["format"]): string {
  switch (format) {
    case "v1-json":
      return "Legacy JSON (v1)";
    case "v1-csv":
      return "Legacy CSV (v1)";
    case "v2-json":
      return "PeakHealth backup (v2 JSON)";
    case "v2-csv":
      return "PeakHealth export (v2 CSV)";
  }
}

export function planImport(
  text: string,
  existing: ExistingRows,
  strategy: ImportStrategy,
): PlanResult {
  if (text.length > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `That file is ${(text.length / 1024 / 1024).toFixed(1)} MB, which is over the ${
        MAX_IMPORT_BYTES / 1024 / 1024
      } MB limit.`,
    };
  }

  const format = detectFormat(text);
  if (!format) {
    return {
      ok: false,
      error:
        "That file is not a PeakHealth export. Expected a v1 or v2 JSON backup, or a v1 or v2 CSV history.",
    };
  }

  if (format === "v1-csv") {
    return { ok: true, plan: importV1Csv(splitV1Csv(text), existing, strategy) };
  }
  if (format === "v2-csv") {
    return { ok: true, plan: importV2Csv(text, existing, strategy) };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file looks like JSON but could not be parsed." };
  }

  if (format === "v1-json") {
    return { ok: true, plan: importV1Json(parsed as never, existing) };
  }
  return { ok: true, plan: importV2Json(parsed, existing, strategy) };
}

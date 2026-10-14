/**
 * Import entry point (§10). Detects the format and routes to the right mapper.
 *
 * Everything upstream of this is pure, so a failed import costs nothing: the
 * caller gets either a plan to preview or a message to show.
 */
import { detectFormat } from "./detect";
import { emptyExisting, type ExistingRows, type ImportPlan, type ImportStrategy } from "./types";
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

  /**
   * §10.3 — what a mapper is allowed to reuse.
   *
   * `merge` reuses what is stored, so a re-import matches instead of duplicating.
   * `replace` empties the database first, so **nothing** on disk can be reused:
   * passing an empty snapshot makes the plan self-contained by construction, with
   * every row it references being a row it will write.
   *
   * This matters because the v1 mappers resolve entities by *name* and adopt the
   * stored row's id when one matches. Against a non-empty snapshot in replace mode
   * that produced a plan referencing rows it did not contain, and the subsequent
   * clear deleted them: after a second replace import of the real backup, `gyms`
   * was empty while 182 workouts still pointed at it.
   */
  const reusePool = strategy === "replace" ? emptyExisting() : existing;

  if (format === "v1-csv") {
    return { ok: true, plan: importV1Csv(splitV1Csv(text), reusePool, strategy) };
  }
  if (format === "v2-csv") {
    return { ok: true, plan: importV2Csv(text, reusePool, strategy) };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file looks like JSON but could not be parsed." };
  }

  if (format === "v1-json") {
    return { ok: true, plan: importV1Json(parsed as never, reusePool, strategy) };
  }
  return { ok: true, plan: importV2Json(parsed, reusePool, strategy) };
}

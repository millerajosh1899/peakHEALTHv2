import { HttpError } from "./http.ts";
import {
  isSyncTable,
  writableColumns,
  type ColumnDef,
  type SyncTable,
} from "./schema.ts";

/** Contract §2.3: one push carries at most 200 changes. */
export const PUSH_MAX_CHANGES = 200;

export interface ParsedChange {
  readonly table: SyncTable;
  readonly row: Record<string, unknown>;
}

export interface RowValues {
  readonly columns: string[];
  readonly values: unknown[];
}

/**
 * Validate the whole batch before anything is written.
 *
 * A shape error is a malformed batch (`400 bad_request`); a row that is shaped
 * correctly but invalid for its table is a per-row `rejected` entry.
 */
export function parsePushBody(body: unknown): ParsedChange[] {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "bad_request");
  }
  const changes = (body as { changes?: unknown }).changes;
  if (!Array.isArray(changes)) throw new HttpError(400, "bad_request");
  if (changes.length > PUSH_MAX_CHANGES) throw new HttpError(413, "too_large");

  const parsed: ParsedChange[] = [];
  for (const change of changes) {
    if (typeof change !== "object" || change === null || Array.isArray(change)) {
      throw new HttpError(400, "bad_request");
    }
    const { table, row } = change as { table?: unknown; row?: unknown };
    if (typeof table !== "string" || !isSyncTable(table)) {
      throw new HttpError(400, "bad_request");
    }
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      throw new HttpError(400, "bad_request");
    }
    const record = row as Record<string, unknown>;
    if (typeof record.id !== "string" || record.id.trim() === "") {
      throw new HttpError(400, "bad_request");
    }
    if (
      typeof record.updated_at !== "string" ||
      Number.isNaN(Date.parse(record.updated_at))
    ) {
      throw new HttpError(400, "bad_request");
    }
    parsed.push({ table, row: record });
  }
  return parsed;
}

function toColumnValue(column: ColumnDef, value: unknown): unknown {
  if (value === undefined || value === null) return null;

  if (column.json) {
    // Arrays would otherwise become Postgres array literals; objects are
    // serialised explicitly so both shapes land as JSONB.
    return typeof value === "string" ? value : JSON.stringify(value);
  }

  if (column.name === "deleted") {
    if (value === true) return 1;
    if (value === false) return 0;
    const numeric = Number(value);
    return numeric === 1 ? 1 : 0;
  }

  if (column.timestamp) {
    if (value instanceof Date) return value.toISOString();
    return String(value);
  }

  return value;
}

/**
 * One wire row as insert/update columns.
 *
 * - `user_id` is always the token's user; whatever the app sent is ignored.
 * - Missing columns are omitted, so database defaults apply on insert and the
 *   existing value is kept on update.
 * - `created_at`/`updated_at` fall back to now for a brand-new row.
 */
export function rowValues(
  table: SyncTable,
  raw: Record<string, unknown>,
  userId: string,
  nowIso: string,
): RowValues {
  const columns: string[] = [];
  const values: unknown[] = [];

  for (const column of writableColumns(table)) {
    let value: unknown;
    if (column.name === "id") {
      value = String(raw.id);
    } else if (column.name === "user_id") {
      value = userId;
    } else if (Object.hasOwn(raw, column.name)) {
      value = toColumnValue(column, raw[column.name]);
    } else if (column.name === "created_at" || column.name === "updated_at") {
      value = nowIso;
    } else {
      continue;
    }
    columns.push(column.name);
    values.push(value);
  }

  return { columns, values };
}

/** A pull row as the app expects it: ISO timestamps, numbers, JSON objects. */
export function serialiseRow(
  table: SyncTable,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const serialised: Record<string, unknown> = {};
  for (const column of writableColumns(table)) {
    const value = row[column.name];
    if (value === undefined) continue;
    if (column.timestamp && value instanceof Date) {
      serialised[column.name] = value.toISOString();
    } else if (column.name === "deleted") {
      serialised[column.name] = Number(value) === 1 ? 1 : 0;
    } else {
      serialised[column.name] = value;
    }
  }
  return serialised;
}

/** A short, user-facing reason for a per-row `rejected` entry. */
export function rejectionReason(error: unknown): string {
  const candidate = error as { code?: string; column?: string; detail?: string };
  switch (candidate.code) {
    case "23505":
      return "A row with the same id or name already exists.";
    case "23503":
      return "A referenced row does not exist.";
    case "23502":
      return `Missing required value${candidate.column ? ` for "${candidate.column}"` : ""}.`;
    case "22P02":
    case "22007":
    case "22008":
      return "A value has the wrong type or format.";
    case "23514":
      return "A value is outside the allowed range.";
    default:
      return "The row could not be saved.";
  }
}

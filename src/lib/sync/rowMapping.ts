/**
 * Row mapping between Dexie and the home server (AD-2).
 *
 * There is almost nothing to map: `lib/db-types.ts` already names every field in
 * the server's snake_case column names, so a row goes over the wire as it is
 * stored. These two functions state that identity in one place — and are the one
 * place to change if the two shapes ever diverge — rather than letting Phase 3
 * spread the assumption through the engine.
 */
import type { BaseRow } from "../db-types";

/** A row as the server sees it: the stored row, full and unredacted. */
export type ServerRow = Record<string, unknown>;

/**
 * Dexie row -> the row a push sends.
 *
 * Full rows, including the app's own `deleted` flag: the server stores it so a
 * pulled row can be filtered by the same index the app uses (D-18).
 *
 * Copies key by key rather than spreading: row interfaces have no index
 * signature, so a plain spread is not assignable to a plain record type.
 */
export function toServerRow<T extends BaseRow>(row: T): ServerRow {
  const serverRow: ServerRow = {};
  for (const [key, value] of Object.entries(row)) {
    serverRow[key] = value;
  }
  return serverRow;
}

/**
 * Server row -> Dexie row.
 *
 * `deleted` is the indexable mirror of `deleted_at`, and every live-row query is
 * `where("deleted").equals(0)` (D-18). A pulled row that arrived without the
 * flag would therefore be invisible in the app, so derive it when it is absent
 * or malformed rather than trusting the wire.
 */
export function fromServerRow(row: ServerRow): BaseRow & ServerRow {
  const deletedAt = typeof row.deleted_at === "string" ? row.deleted_at : null;
  const provided = row.deleted;
  const deleted: 0 | 1 =
    provided === 0 || provided === 1 ? provided : deletedAt === null ? 0 : 1;

  return { ...row, deleted_at: deletedAt, deleted } as BaseRow & ServerRow;
}

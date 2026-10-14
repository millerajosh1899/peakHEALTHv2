/**
 * Envelope helpers for the `BaseRow` every synced table carries (§5).
 * Used by the seed and by every feature `repo.ts`.
 */
import type { BaseRow } from "./db-types";
import { nowIso } from "./dates";
import { LOCAL_USER_ID, newId } from "./ids";

/** A brand new row, stamped with a client-generated UUID and UTC timestamps. */
export function newRow(userId: string = LOCAL_USER_ID): BaseRow {
  const timestamp = nowIso();
  return {
    id: newId(),
    user_id: userId,
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    deleted: 0,
  };
}

/** Bump `updated_at`; used by every mutation so last-write-wins is meaningful. */
export function touch<T extends BaseRow>(row: T): T {
  return { ...row, updated_at: nowIso() };
}

/** AD-2: deletes are soft. The row stays and is filtered out of every query. */
export function softDeleteRow<T extends BaseRow>(row: T): T {
  const timestamp = nowIso();
  return { ...row, deleted_at: timestamp, updated_at: timestamp, deleted: 1 };
}

/** Undo a soft delete (used by the import "replace" strategy preview). */
export function restoreRow<T extends BaseRow>(row: T): T {
  return { ...row, deleted_at: null, updated_at: nowIso(), deleted: 0 };
}

/** True when a row is not soft-deleted. */
export function isLive(row: BaseRow): boolean {
  return row.deleted_at === null;
}

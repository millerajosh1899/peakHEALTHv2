/**
 * Shared repository helpers (AD-4).
 *
 * Five entities (gyms, muscle groups, equipment, plates, set types) need the
 * same three operations, and the brief forbids copy-paste. These are the
 * primitives; each feature's `repo.ts` composes them and adds its own rules.
 */
import type { Table } from "dexie";
import type { BaseRow } from "./db-types";
import { nowIso } from "./dates";
import { softDeleteRow, touch } from "./row";
import { enqueueOutbox } from "./sync/outbox";

/**
 * Every read in the app filters soft-deleted rows (AD-2, I-3).
 *
 * `deleted_at` cannot be indexed because IndexedDB cannot index `null`, so this
 * is a predicate rather than a `where()` clause. At this data size that is both
 * correct and fast.
 */
export async function listLive<T extends BaseRow>(table: Table<T, string>): Promise<T[]> {
  return table.filter((row) => row.deleted_at === null).toArray();
}

/** Read one live row by id, treating a soft-deleted row as absent. */
export async function getLive<T extends BaseRow>(
  table: Table<T, string>,
  id: string,
): Promise<T | undefined> {
  const row = await table.get(id);
  return row && row.deleted_at === null ? row : undefined;
}

/**
 * Open a write transaction that also covers `outbox` and `meta`.
 *
 * `meta` is **required**: `enqueueOutbox` reads the storage mode before deciding
 * whether to queue, and reading a table that is outside the transaction's scope
 * throws `NotFoundError: The specified object store was not found`. Declaring
 * both auxiliary tables here means callers cannot forget them.
 */
async function writeTransaction<T extends BaseRow>(
  table: Table<T, string>,
  fn: () => Promise<void>,
): Promise<void> {
  await table.db.transaction(
    "rw",
    table,
    table.db.table("outbox"),
    table.db.table("meta"),
    fn,
  );
}

/**
 * Insert or replace a row, bumping `updated_at` and queuing it for sync.
 * The write and the outbox entry share one transaction so a crash cannot leave
 * a row saved but unsynced (or vice versa).
 */
export async function putRow<T extends BaseRow>(
  table: Table<T, string>,
  tableName: string,
  row: T,
): Promise<T> {
  const next = touch(row);
  await writeTransaction(table, async () => {
    await table.put(next);
    await enqueueOutbox(tableName, next.id, "put", next);
  });
  return next;
}

/** Soft-delete a row by id (I-2). A missing row is a no-op. */
export async function softDeleteRowById<T extends BaseRow>(
  table: Table<T, string>,
  tableName: string,
  id: string,
): Promise<void> {
  const current = await table.get(id);
  if (!current || current.deleted_at !== null) return;
  const next = softDeleteRow(current);
  await writeTransaction(table, async () => {
    await table.put(next);
    await enqueueOutbox(tableName, next.id, "put", next);
  });
}

/** Hard-delete rows, used only by reset and the 30-day purge (AD-2). */
export async function purgeRows<T extends BaseRow>(
  table: Table<T, string>,
  ids: string[],
): Promise<void> {
  await table.bulkDelete(ids);
}

/**
 * Reorder rows by rewriting their `position`/`sort_order` field.
 * Used by the split editor's day list and the Rep Types ordering (§7.9).
 */
export async function reorder<T extends BaseRow>(
  table: Table<T, string>,
  tableName: string,
  ordered: T[],
  apply: (row: T, index: number) => T,
): Promise<void> {
  const next = ordered.map((row, index) => touch(apply(row, index)));
  await writeTransaction(table, async () => {
    await table.bulkPut(next);
    for (const row of next) {
      await enqueueOutbox(tableName, row.id, "put", row);
    }
  });
}

/** Timestamp helper re-exported so repos need only one import. */
export { nowIso };

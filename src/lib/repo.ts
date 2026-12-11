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
 * Uses the `deleted` index (D-18): IndexedDB cannot index `null`, so `deleted_at`
 * was always a full predicate scan. `deleted` is `0` for live rows and indexed.
 */
export async function listLive<T extends BaseRow>(table: Table<T, string>): Promise<T[]> {
  return table.where("deleted").equals(0).toArray();
}

/**
 * Live rows of `table` whose `index` matches any of `ids`, resolved as one
 * index seek per id running in parallel.
 *
 * Why not `anyOf(ids)`: measured in a real browser (4× CPU, 4,500 sets), three
 * per-key seeks take ~2ms where a full scan takes ~220ms — but Dexie's `anyOf`
 * is pathologically slow under fake-indexeddb, which the unit tests run
 * against. Per-key `equals` seeks are fast in BOTH environments. Why not the
 * `deleted` index: it does not narrow anything when most rows are live (seek
 * measured 233ms vs 218ms for the scan — no win).
 */
export async function listLiveForKeys<T extends BaseRow>(
  table: Table<T, string>,
  index: string,
  ids: string[],
): Promise<T[]> {
  const chunks = await Promise.all(
    ids.map((id) =>
      table
        .where(index)
        .equals(id)
        .and((row) => row.deleted === 0)
        .toArray(),
    ),
  );
  return chunks.flat();
}

/**
 * Read one live row by id, treating a soft-deleted row as absent.
 *
 * The `deleted` flag decides, not `deleted_at`: every read filters on the flag
 * (D-18), so a row the app shows must be readable here too. A row with a stray
 * `deleted_at` but `deleted: 0` used to load as absent, which made its repo
 * silently do nothing.
 */
export async function getLive<T extends BaseRow>(
  table: Table<T, string>,
  id: string,
): Promise<T | undefined> {
  const row = await table.get(id);
  return row && row.deleted !== 1 ? row : undefined;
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

/**
 * Soft-delete a row by id (I-2). A missing row, or one already flagged deleted,
 * is a no-op.
 *
 * Only `deleted` is trusted: a row with a `deleted_at` timestamp but
 * `deleted: 0` is still listed by every query, so returning early on
 * `deleted_at` alone left a row on screen that nothing could delete.
 */
export async function softDeleteRowById<T extends BaseRow>(
  table: Table<T, string>,
  tableName: string,
  id: string,
): Promise<void> {
  const current = await table.get(id);
  if (!current || current.deleted === 1) return;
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

/**
 * AD-2 — the push side of the sync engine.
 *
 * Every local write appends to `outbox`. The SyncEngine drains it to the home
 * server in batches, on a 2 s debounce, on reconnect and on app focus.
 *
 * Phase 3 adds the flush/retry loop; this module owns only the queue and the
 * storage mode it depends on.
 */
import type { OutboxOp } from "../db-types";
import { nowIso } from "../dates";
import { db } from "../db";
import { newId } from "../ids";
import { META_KEYS } from "../meta";
import { notifyLocalWrite } from "./syncBus";

/** `'local'` is this device only; `'server'` mirrors every write to the server. */
export type StorageMode = "local" | "server";

/** Read the mode. Anything unrecognised (or missing) means local-only. */
export async function getStorageMode(): Promise<StorageMode> {
  const entry = await db.meta.get(META_KEYS.storageMode);
  return entry?.value === "server" ? "server" : "local";
}

/** Flip between local-only and server mode. Settings owns the user-facing flow. */
export async function setStorageMode(mode: StorageMode): Promise<void> {
  await db.meta.put({ key: META_KEYS.storageMode, value: mode });
}

/**
 * Queue a row for push.
 *
 * In local-only mode nothing is queued: there is no remote to converge with,
 * and an unbounded outbox would grow forever on a device that never syncs.
 * Switching Local -> Server performs an explicit bulk upload instead, which is
 * exactly what §7.9 describes ("Upload local data to cloud").
 */
export async function enqueueOutbox(
  table: string,
  rowId: string,
  op: OutboxOp,
  payload: unknown,
): Promise<void> {
  if ((await getStorageMode()) !== "server") return;
  await db.outbox.add({
    id: newId(),
    table,
    row_id: rowId,
    op,
    payload: JSON.stringify(payload),
    queued_at: nowIso(),
  });

  // AD-2's write trigger. Listeners only start a 2 s timer — never a query,
  // because this still runs inside the caller's write transaction (D-11).
  notifyLocalWrite();
}

/** How many rows are waiting to be pushed. Shown in the sync status indicator. */
export async function pendingOutboxCount(): Promise<number> {
  return db.outbox.count();
}

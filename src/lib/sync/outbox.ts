/**
 * AD-2 — the push side of the sync engine.
 *
 * Every local write appends to `outbox`. The SyncEngine flushes it to Supabase
 * with `upsert` in batches, on a 2 s debounce, on reconnect and on app focus.
 *
 * Phase 1 provides the queue; the flush/retry loop lands in Phase 8.
 */
import type { OutboxOp } from "../db-types";
import { nowIso } from "../dates";
import { db } from "../db";
import { newId } from "../ids";

/** Meta key holding `'local' | 'supabase'` (§5, §7.9 Data Management). */
export const STORAGE_MODE_KEY = "storageMode";

export async function getStorageMode(): Promise<"local" | "supabase"> {
  const entry = await db.meta.get(STORAGE_MODE_KEY);
  return entry?.value === "supabase" ? "supabase" : "local";
}

/** Flip between local-only and cloud (Supabase) mode from Settings. */
export async function setStorageMode(mode: "local" | "supabase"): Promise<void> {
  await db.meta.put({ key: STORAGE_MODE_KEY, value: mode });
}

/**
 * Queue a row for push.
 *
 * In local-only mode nothing is queued: there is no remote to converge with,
 * and an unbounded outbox would grow forever on a device that never syncs.
 * Switching Local -> Supabase performs an explicit bulk upload instead, which
 * is exactly what §7.9 describes ("Upload local data to cloud").
 */
export async function enqueueOutbox(
  table: string,
  rowId: string,
  op: OutboxOp,
  payload: unknown,
): Promise<void> {
  if ((await getStorageMode()) !== "supabase") return;
  await db.outbox.add({
    id: newId(),
    table,
    row_id: rowId,
    op,
    payload: JSON.stringify(payload),
    queued_at: nowIso(),
  });
}

/** How many rows are waiting to be pushed. Shown in the sync status indicator. */
export async function pendingOutboxCount(): Promise<number> {
  return db.outbox.count();
}

/**
 * A one-event bus between the write path and the sync engine.
 *
 * `enqueueOutbox` runs inside a Dexie transaction, so it cannot call the engine
 * directly: the engine reads the database, and reading an undeclared store
 * inside a transaction throws (D-11). This bus only carries a notification —
 * listeners must schedule work (the 2 s debounce) rather than query immediately.
 *
 * It exists as its own module so `outbox.ts` does not have to import the engine,
 * while the engine imports the outbox for the storage mode.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

/** Tell listeners that a row was queued for push (AD-2's write trigger). */
export function notifyLocalWrite(): void {
  for (const listener of listeners) listener();
}

/** Subscribe to write notifications. Returns an unsubscribe function. */
export function onLocalWrite(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

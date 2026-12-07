/**
 * AD-2 — the sync engine.
 *
 * **Push** drains the outbox to the home server in table order, in batches the
 * contract accepts. **Pull** walks the server's change log from
 * `meta.pullCursor` and merges last-write-wins on `updated_at`.
 *
 * The engine is UI-agnostic on purpose: it takes a client factory (so tests can
 * inject a fake) and publishes a small status snapshot that `useSync` subscribes
 * to. It never deletes user data — a rejected row becomes a sync issue, and an
 * expired token only stops syncing.
 */
import type { BaseRow } from "../db-types";
import { db } from "../db";
import { nowIso } from "../dates";
import {
  appendSyncIssues,
  getAuthToken,
  getPullCursor,
  setAuthToken,
  setLastSyncAt,
  setPullCursor,
  type SyncIssue,
} from "../meta";
// AD-10 says cross-feature imports go through `features/prs/index.ts`, but that
// barrel also re-exports the PR React components, and the engine is reachable
// from the root layout (AppBootstrap). Importing the repo module directly keeps
// the components out of the shared bundle — the same trade `features/
// data-management/repo.ts` makes for `rebuildAllBoards`.
import { rebuildBoardsForExercises } from "@/features/prs/repo";
import {
  PULL_DEFAULT_LIMIT,
  PUSH_MAX_CHANGES,
  SYNC_TABLES,
  type PullResponse,
  type SyncChange,
  type SyncTable,
} from "./apiTypes";
import { getStorageMode } from "./outbox";
import { fromServerRow, toServerRow } from "./rowMapping";
import { ApiError, type ApiErrorKind, type ServerClient } from "./serverClient";

/** What the UI shows. `error` carries the reason, never just "failed". */
export type SyncStatus = "idle" | "syncing" | "error" | "signed_out";

export interface SyncState {
  status: SyncStatus;
  /** Present when `status === "error"`. */
  error?: ApiErrorKind;
}

export interface SyncEngine {
  /** Run a pass. Concurrent calls share one run (the single-flight guard). */
  sync: () => Promise<void>;
  /** Current snapshot; stable between changes, for `useSyncExternalStore`. */
  getState: () => SyncState;
  subscribe: (listener: () => void) => () => void;
}

export interface SyncEngineOptions {
  /** The client for the current `meta.serverUrl`, or null when no server is set. */
  getClient: () => Promise<ServerClient | null>;
}

interface QueuedChange {
  /** The outbox row's own id — what gets deleted once the server settles it. */
  entryId: string;
  change: SyncChange;
}

function isSyncTable(table: string): table is SyncTable {
  return (SYNC_TABLES as readonly string[]).includes(table);
}

/**
 * Read the outbox in push order: `SYNC_TABLES` order (foreign-key order), then
 * queue order inside a table.
 *
 * An entry whose payload will not parse can never succeed, so it is dropped and
 * recorded as an issue rather than left to wedge the queue forever.
 */
async function readQueue(): Promise<QueuedChange[]> {
  const entries = await db.outbox.toArray();
  entries.sort(
    (a, b) => a.queued_at.localeCompare(b.queued_at) || a.id.localeCompare(b.id),
  );

  const byTable = new Map<string, typeof entries>();
  for (const entry of entries) {
    const bucket = byTable.get(entry.table);
    if (bucket) bucket.push(entry);
    else byTable.set(entry.table, [entry]);
  }

  const queued: QueuedChange[] = [];
  const corrupt: SyncIssue[] = [];

  for (const table of SYNC_TABLES) {
    for (const entry of byTable.get(table) ?? []) {
      let row: Record<string, unknown>;
      try {
        row = JSON.parse(entry.payload) as Record<string, unknown>;
      } catch {
        corrupt.push({
          table: entry.table,
          id: entry.row_id,
          reason: "The queued change could not be read",
          at: nowIso(),
        });
        await db.outbox.delete(entry.id);
        continue;
      }
      queued.push({
        entryId: entry.id,
        change: { table, row: toServerRow(row as BaseRow & Record<string, unknown>) },
      });
    }
  }

  if (corrupt.length > 0) await appendSyncIssues(corrupt);
  return queued;
}

/**
 * Push every queued change.
 *
 * A change is dropped from the outbox only when the server names its row in
 * `accepted`, `stale` or `rejected`. Anything unlisted stays for the next run.
 */
async function pushOutbox(client: ServerClient): Promise<void> {
  const queued = await readQueue();
  const issues: SyncIssue[] = [];
  const at = nowIso();

  for (let start = 0; start < queued.length; start += PUSH_MAX_CHANGES) {
    const batch = queued.slice(start, start + PUSH_MAX_CHANGES);
    const response = await client.push(batch.map((item) => item.change));

    const settledIds = new Set<string>([
      ...response.accepted,
      ...response.stale,
      ...response.rejected.map((rejection) => rejection.id),
    ]);

    // Every outbox entry for a settled row goes, not just the one that was sent:
    // a row written three times is one row on the server.
    const settled = batch.filter((item) => settledIds.has(String(item.change.row.id)));
    if (settled.length > 0) {
      await db.outbox.bulkDelete(settled.map((item) => item.entryId));
    }

    for (const rejection of response.rejected) {
      issues.push({
        table: rejection.table,
        id: rejection.id,
        reason: rejection.reason,
        at,
      });
    }
  }

  if (issues.length > 0) await appendSyncIssues(issues);
}

/**
 * Apply one pull page, then persist its cursor.
 *
 * The rows and the cursor share one transaction so an interrupted pull can never
 * skip a page: either both land or neither does.
 */
async function applyPage(changes: SyncChange[], nextCursor: number): Promise<void> {
  const tables = [...new Set(changes.map((change) => change.table))].filter(isSyncTable);

  await db.transaction("rw", [...tables.map((table) => db.table(table)), db.meta], async () => {
    for (const change of changes) {
      if (!isSyncTable(change.table)) continue;

      const incoming = fromServerRow(change.row);
      const table = db.table(change.table);
      const existing = (await table.get(String(incoming.id))) as
        | (BaseRow & { updated_at?: string })
        | undefined;

      // Last write wins on `updated_at`. A tie applies the server's copy, which
      // matches the server's own "ties accepted" rule on push.
      if (existing && String(existing.updated_at) > String(incoming.updated_at)) continue;

      await table.put(incoming);
    }

    await setPullCursor(nextCursor);
  });
}

/** Pull every page, then rebuild the PR boards the pulled sets touched (PR-11). */
async function pullChanges(client: ServerClient): Promise<void> {
  let cursor = await getPullCursor();
  const touchedLinks: string[] = [];

  for (;;) {
    const page: PullResponse = await client.pull(cursor, PULL_DEFAULT_LIMIT);

    for (const change of page.changes) {
      if (change.table !== "sets") continue;
      const linkId = change.row.workout_exercise_id;
      if (typeof linkId === "string") touchedLinks.push(linkId);
    }

    await applyPage(page.changes, page.nextCursor);

    // A server that stops advancing while still claiming `hasMore` would loop
    // forever; treat a non-advancing cursor as the end.
    if (!page.hasMore || page.nextCursor === cursor) break;
    cursor = page.nextCursor;
  }

  if (touchedLinks.length === 0) return;

  const links = await db.workout_exercises.bulkGet([...new Set(touchedLinks)]);
  const exerciseIds = new Set<string>();
  for (const link of links) {
    if (link) exerciseIds.add(link.exercise_id);
  }

  // Derived data is never synced, so it is rebuilt rather than uploaded (AD-3).
  if (exerciseIds.size > 0) await rebuildBoardsForExercises([...exerciseIds]);
}

export function createSyncEngine({ getClient }: SyncEngineOptions): SyncEngine {
  let state: SyncState = { status: "idle" };
  const listeners = new Set<() => void>();
  let inFlight: Promise<void> | null = null;

  function setState(next: SyncState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  /** One pass. Never rejects: every failure becomes a status. */
  async function run(): Promise<void> {
    try {
      // Gate: only a signed-in device in server mode has anywhere to sync to.
      if ((await getStorageMode()) !== "server") {
        setState({ status: "idle" });
        return;
      }
      if ((await getAuthToken()) === null) {
        setState({ status: "signed_out" });
        return;
      }

      const client = await getClient();
      if (!client) {
        setState({ status: "idle" });
        return;
      }

      setState({ status: "syncing" });
      await pushOutbox(client);
      await pullChanges(client);
      await setLastSyncAt(nowIso());
      setState({ status: "idle" });
    } catch (error) {
      const kind: ApiErrorKind = error instanceof ApiError ? error.kind : "server";

      // An expired token stops syncing and keeps every row and the cached user.
      if (kind === "unauthorized") {
        try {
          await setAuthToken(null);
        } catch {
          // A failed write here must not turn a sign-out into a crash; the next
          // run still sees no usable session and asks again.
        }
        setState({ status: "signed_out" });
        return;
      }

      // offline / timeout / server: the outbox is untouched and the next trigger
      // retries. The UI shows the status; nothing is toasted per tick.
      setState({ status: "error", error: kind });
    }
  }

  return {
    sync() {
      // Single-flight: a debounce, a focus event and the 60 s tick can all land
      // together; they share one pass rather than racing over the same outbox.
      if (inFlight) return inFlight;
      inFlight = run().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

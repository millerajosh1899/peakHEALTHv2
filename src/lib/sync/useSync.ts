"use client";

/**
 * Sync status for the UI (v3 Phase 3).
 *
 * Two sources, deliberately: the engine owns the in-flight status (it is not in
 * the database), while the counts and timestamps are `meta`/`outbox` queries, so
 * they stay live through Dexie's own change tracking rather than polling.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { useSyncExternalStore } from "react";
import { getAuthUser, getLastSyncAt, getSyncIssues, type SyncIssue } from "../meta";
import { readConnectionStatus } from "./connection";
import { getStorageMode, pendingOutboxCount, type StorageMode } from "./outbox";
import { syncEngine, syncNow } from "./runtime";
import type { SyncStatus } from "./engine";
import type { ApiErrorKind } from "./serverClient";
import type { ServerUser } from "./apiTypes";

export interface SyncStatusView {
  /** `local` is this device only; `server` mirrors every write. */
  mode: StorageMode;
  status: SyncStatus;
  /** Why the last pass failed, when `status === "error"`. */
  error: ApiErrorKind | null;
  /** Rows waiting to be pushed. */
  pending: number;
  /** Rows the server refused, oldest first (capped at 50). */
  issues: SyncIssue[];
  lastSyncAt: string | null;
  /** The user from the last successful sign-in, or null. */
  user: ServerUser | null;
  syncNow: () => Promise<void>;
}

/** The live storage mode, for screens that need only the mode (§7.9). */
export function useStorageMode(): StorageMode {
  return useLiveQuery(() => getStorageMode(), []) ?? "local";
}

/**
 * True while this device is signed in to a home server (§13).
 *
 * The nav uses it to decide whether the Coach tab is offered at all. Until the
 * `meta` read resolves this is `false`, so the prerendered HTML and the first
 * client frame agree and no tab appears that may not work.
 */
export function useServerConnected(): boolean {
  const status = useLiveQuery(() => readConnectionStatus(), []);
  return status?.kind === "signed_in";
}

export function useSync(): SyncStatusView {
  const state = useSyncExternalStore(
    syncEngine.subscribe,
    syncEngine.getState,
    syncEngine.getState,
  );

  const mode = useLiveQuery(() => getStorageMode(), []);
  const pending = useLiveQuery(() => pendingOutboxCount(), []);
  const issues = useLiveQuery(() => getSyncIssues(), []);
  const lastSyncAt = useLiveQuery(() => getLastSyncAt(), []);
  const user = useLiveQuery(() => getAuthUser(), []);

  return {
    mode: mode ?? "local",
    status: state.status,
    error: state.error ?? null,
    pending: pending ?? 0,
    issues: issues ?? [],
    lastSyncAt: lastSyncAt ?? null,
    user: user ?? null,
    syncNow,
  };
}

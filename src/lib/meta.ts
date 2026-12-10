/**
 * Small typed accessors for the `meta` key/value table (§5).
 *
 * `meta` is local-only bookkeeping: it never syncs, and every value is a string.
 * The helpers here are the only place that knows how the server-connection keys
 * are serialised, so Phase 3 and Phase 4 read and write them one way.
 */
import { db } from "./db";
import type { ServerUser } from "./sync/apiTypes";

export async function getMeta(key: string): Promise<string | undefined> {
  const entry = await db.meta.get(key);
  return entry?.value;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await db.meta.put({ key, value });
}

export async function deleteMeta(key: string): Promise<void> {
  await db.meta.delete(key);
}

/** Meta keys used across the app, kept in one place to avoid typos. */
export const META_KEYS = {
  /** `'1'` once the user has explicitly chosen a nav orientation (§6). */
  navOrientationPinned: "navOrientationPinned",
  /** Last Settings accordion section the user opened (§7.9). */
  lastSettingsSection: "lastSettingsSection",
  /** `'local'` (this device only) or `'server'` (mirrored to the home server). */
  storageMode: "storageMode",
  /** The address typed in Settings — the app's only source of a server URL. */
  serverUrl: "serverUrl",
  /** Bearer token from `POST /api/v1/auth/login`. */
  authToken: "authToken",
  /** JSON `{ id, username, displayName }`, or absent when signed out. */
  authUser: "authUser",
  /** Pull cursor, stored as a decimal string. Opaque to the app. */
  pullCursor: "pullCursor",
  /** JSON array of the last {@link MAX_SYNC_ISSUES} rejected rows. */
  syncIssues: "syncIssues",
  /** ISO timestamp of the last successful sync (AD-2). */
  lastSyncAt: "lastSyncAt",
  /** `'1'` while a device that used the old cloud sync still needs its server. */
  needsServerSetup: "needsServerSetup",
  /** `'0'` once the user turns Coach and Planner off in Appearance (§7.9). */
  coachEnabled: "coachEnabled",
} as const;

/** A row the server refused, kept so the user can see what did not sync. */
export interface SyncIssue {
  table: string;
  id: string;
  reason: string;
  at: string;
}

/** The sync-issue list is capped so a permanent rejection cannot grow forever. */
export const MAX_SYNC_ISSUES = 50;

function parseJson<T>(value: string | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** `null` clears the key rather than storing the string "null". */
async function setOrClear(key: string, value: string | null): Promise<void> {
  if (value === null) {
    await deleteMeta(key);
    return;
  }
  await setMeta(key, value);
}

export async function getServerUrl(): Promise<string | null> {
  return (await getMeta(META_KEYS.serverUrl)) ?? null;
}

export async function setServerUrl(value: string | null): Promise<void> {
  await setOrClear(META_KEYS.serverUrl, value);
}

export async function getAuthToken(): Promise<string | null> {
  return (await getMeta(META_KEYS.authToken)) ?? null;
}

export async function setAuthToken(value: string | null): Promise<void> {
  await setOrClear(META_KEYS.authToken, value);
}

export async function getAuthUser(): Promise<ServerUser | null> {
  return parseJson<ServerUser | null>(await getMeta(META_KEYS.authUser), null);
}

export async function setAuthUser(value: ServerUser | null): Promise<void> {
  await setOrClear(META_KEYS.authUser, value === null ? null : JSON.stringify(value));
}

/** The pull cursor is an opaque increasing integer; 0 means "from the start". */
export async function getPullCursor(): Promise<number> {
  const raw = await getMeta(META_KEYS.pullCursor);
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export async function setPullCursor(cursor: number): Promise<void> {
  await setMeta(META_KEYS.pullCursor, String(Math.max(0, Math.trunc(cursor))));
}

export async function getSyncIssues(): Promise<SyncIssue[]> {
  return parseJson<SyncIssue[]>(await getMeta(META_KEYS.syncIssues), []);
}

/** Append rejections, keeping only the most recent {@link MAX_SYNC_ISSUES}. */
export async function appendSyncIssues(issues: SyncIssue[]): Promise<void> {
  if (issues.length === 0) return;
  const existing = await getSyncIssues();
  const next = [...existing, ...issues].slice(-MAX_SYNC_ISSUES);
  await setMeta(META_KEYS.syncIssues, JSON.stringify(next));
}

export async function clearSyncIssues(): Promise<void> {
  await deleteMeta(META_KEYS.syncIssues);
}

export async function getLastSyncAt(): Promise<string | null> {
  return (await getMeta(META_KEYS.lastSyncAt)) ?? null;
}

export async function setLastSyncAt(value: string | null): Promise<void> {
  await setOrClear(META_KEYS.lastSyncAt, value);
}

/** True while the one-time "cloud sync has moved" banner still applies. */
export async function needsServerSetup(): Promise<boolean> {
  return (await getMeta(META_KEYS.needsServerSetup)) === "1";
}

export async function clearNeedsServerSetup(): Promise<void> {
  await deleteMeta(META_KEYS.needsServerSetup);
}

/**
 * Coach and Planner are available unless the user turned them off (§7.9).
 *
 * The switch is local to this device, like the nav orientation pin: it is a
 * display choice, and a synced profile column would need a server change.
 */
export async function getCoachEnabled(): Promise<boolean> {
  return (await getMeta(META_KEYS.coachEnabled)) !== "0";
}

export async function setCoachEnabled(enabled: boolean): Promise<void> {
  await setMeta(META_KEYS.coachEnabled, enabled ? "1" : "0");
}

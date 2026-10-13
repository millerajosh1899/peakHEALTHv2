/**
 * Small typed accessors for the `meta` key/value table (§5).
 */
import { db } from "./db";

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
  /** ISO timestamp of the last successful sync pull (AD-2). */
  lastPulledAt: "lastPulledAt",
} as const;

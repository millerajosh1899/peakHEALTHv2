/**
 * AD-4: data access goes through repositories. Components never touch `db`.
 */
import type { Profile } from "@/lib/db-types";
import { db } from "@/lib/db";
import { touch } from "@/lib/row";
import { enqueueOutbox } from "@/lib/sync/outbox";

/** There is exactly one profile row per user. */
export async function getProfile(): Promise<Profile | undefined> {
  return db.profiles.filter((row) => row.deleted_at === null).first();
}

/** Patch the single profile row and queue it for sync. */
export async function updateProfile(
  patch: Partial<Omit<Profile, "id" | "created_at" | "user_id">>,
): Promise<Profile | undefined> {
  const current = await getProfile();
  if (!current) return undefined;
  const next = touch({ ...current, ...patch });
  await db.profiles.put(next);
  await enqueueOutbox("profiles", next.id, "put", next);
  return next;
}

/**
 * Workout feature — Phase 1 exposes only what the app shell needs to show the
 * Live Workout shortcut. Logging itself lands in Phase 3.
 */
import type { Workout } from "@/lib/db-types";
import { db } from "@/lib/db";
import { touch } from "@/lib/row";
import { enqueueOutbox } from "@/lib/sync/outbox";

/** §8.3: at most one workout may be `active` or `paused` at a time. */
export async function getActiveWorkout(): Promise<Workout | undefined> {
  return db.workouts
    .filter(
      (row) =>
        row.deleted_at === null && (row.status === "active" || row.status === "paused"),
    )
    .first();
}

/** Patch a workout and queue it for sync. */
export async function updateWorkout(
  id: string,
  patch: Partial<Omit<Workout, "id" | "created_at" | "user_id">>,
): Promise<void> {
  const current = await db.workouts.get(id);
  if (!current) return;
  const next = touch({ ...current, ...patch });
  await db.workouts.put(next);
  await enqueueOutbox("workouts", next.id, "put", next);
}

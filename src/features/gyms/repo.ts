/**
 * Gyms (§7.9 Gym Locations).
 *
 * Deleting a gym that has workouts sets those workouts' `gym_id` to null after
 * confirmation, so history is preserved and simply loses its location.
 */
import type { Gym } from "@/lib/db-types";
import { db } from "@/lib/db";
import { createNamedEntityRepo } from "@/lib/named-entity-repo";
import { softDeleteRowById } from "@/lib/repo";

export const gymsRepo = createNamedEntityRepo<Gym>({
  table: db.gyms,
  tableName: "gyms",
  build: () => ({}),
});

export const listGyms = gymsRepo.list;
export const getGym = gymsRepo.get;
export const createGym = gymsRepo.create;
export const renameGym = gymsRepo.rename;
export const ensureGym = gymsRepo.ensure;

/** How many live workouts reference this gym. Drives the delete warning. */
export async function countWorkoutsUsingGym(gymId: string): Promise<number> {
  return db.workouts
    .where("gym_id")
    .equals(gymId)
    .and((workout) => workout.deleted === 0)
    .count();
}

/**
 * Workout counts for every gym at once, keyed by gym id.
 *
 * The Settings section needs this for all rows simultaneously, and a component
 * may not query `db` directly (AD-4), so the aggregate lives here.
 */
export async function countWorkoutsPerGym(): Promise<Record<string, number>> {
  const workouts = await db.workouts
    .where("deleted")
    .equals(0)
    .and((workout) => workout.gym_id !== null)
    .toArray();

  const counts: Record<string, number> = {};
  for (const workout of workouts) {
    const gymId = workout.gym_id as string;
    counts[gymId] = (counts[gymId] ?? 0) + 1;
  }
  return counts;
}


/**
 * Delete a gym. Any workout that referenced it keeps its history but loses the
 * location (`gym_id = null`), matching §7.9.
 * Returns the number of workouts that were detached.
 */
export async function deleteGym(gymId: string): Promise<number> {
  const affected = await db.workouts
    .where("gym_id")
    .equals(gymId)
    .and((workout) => workout.deleted === 0)
    .toArray();

  await db.transaction("rw", db.workouts, db.gyms, db.outbox, db.meta, async () => {
    for (const workout of affected) {
      await db.workouts.put({ ...workout, gym_id: null });
    }
    await softDeleteRowById(db.gyms, "gyms", gymId);
  });

  return affected.length;
}

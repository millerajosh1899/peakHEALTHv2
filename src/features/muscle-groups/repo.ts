/**
 * Muscle groups (§7.9 Muscle Groups).
 *
 * Deleting warns with the number of exercises and split days that use it, then
 * removes it from their arrays rather than leaving dangling ids.
 */
import type { MuscleGroup } from "@/lib/db-types";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { createNamedEntityRepo } from "@/lib/named-entity-repo";

export const muscleGroupsRepo = createNamedEntityRepo<MuscleGroup>({
  table: db.muscle_groups,
  tableName: "muscle_groups",
  build: () => ({}),
});

export const listMuscleGroups = muscleGroupsRepo.list;
export const getMuscleGroup = muscleGroupsRepo.get;
export const createMuscleGroup = muscleGroupsRepo.create;
export const renameMuscleGroup = muscleGroupsRepo.rename;
export const ensureMuscleGroup = muscleGroupsRepo.ensure;

export interface MuscleGroupUsage {
  exercises: number;
  splitDays: number;
}

/**
 * Usage counts for every muscle group at once, keyed by muscle group id.
 *
 * Settings needs this for all rows at once and components may not query `db`
 * directly (AD-4), so the aggregate lives in the repo.
 */
export async function countUsageByMuscleGroup(): Promise<
  Record<string, MuscleGroupUsage>
> {
  const [exercises, splitDays] = await Promise.all([
    listLive(db.exercises),
    listLive(db.split_days),
  ]);

  const counts: Record<string, MuscleGroupUsage> = {};
  const bump = (id: string, key: keyof MuscleGroupUsage) => {
    const current = counts[id] ?? { exercises: 0, splitDays: 0 };
    current[key] += 1;
    counts[id] = current;
  };

  for (const exercise of exercises) {
    for (const id of exercise.muscle_group_ids) bump(id, "exercises");
  }
  for (const day of splitDays) {
    for (const id of day.muscle_group_ids) bump(id, "splitDays");
  }
  return counts;
}

export async function countMuscleGroupUsage(
  muscleGroupId: string,
): Promise<MuscleGroupUsage> {
  const [exercises, splitDays] = await Promise.all([
    // exercises has a multi-entry `*muscle_group_ids` index — a direct seek.
    db.exercises
      .where("muscle_group_ids")
      .equals(muscleGroupId)
      .and((row) => row.deleted === 0)
      .count(),
    // split_days does not, so seek `deleted` and match the array in memory.
    db.split_days
      .where("deleted")
      .equals(0)
      .and((row) => row.muscle_group_ids.includes(muscleGroupId))
      .count(),
  ]);
  return { exercises, splitDays };
}

/**
 * Delete a muscle group and strip it from every exercise and split day that
 * referenced it, in one transaction.
 */
export async function deleteMuscleGroup(muscleGroupId: string): Promise<void> {
  const [exercises, splitDays] = await Promise.all([
    db.exercises
      .where("muscle_group_ids")
      .equals(muscleGroupId)
      .and((row) => row.deleted === 0)
      .toArray(),
    db.split_days
      .where("deleted")
      .equals(0)
      .and((row) => row.muscle_group_ids.includes(muscleGroupId))
      .toArray(),
  ]);

  await db.transaction(
    "rw",
    db.exercises,
    db.split_days,
    db.muscle_groups,
    db.outbox, db.meta,
    async () => {
      for (const exercise of exercises) {
        await db.exercises.put({
          ...exercise,
          muscle_group_ids: exercise.muscle_group_ids.filter(
            (id) => id !== muscleGroupId,
          ),
        });
      }
      for (const day of splitDays) {
        await db.split_days.put({
          ...day,
          muscle_group_ids: day.muscle_group_ids.filter((id) => id !== muscleGroupId),
        });
      }
      await muscleGroupsRepo.remove(muscleGroupId);
    },
  );
}

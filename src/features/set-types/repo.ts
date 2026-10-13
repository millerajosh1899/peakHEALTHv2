/**
 * Rep Types — set types (§7.9 Rep Types, AD-11).
 *
 * Rules:
 *  - the last remaining type cannot be deleted
 *  - deleting a type that is in use requires a replacement type, and every set
 *    referencing it is reassigned in the same transaction
 *  - `counts_for_prs` is user-toggleable and changes PR eligibility (PR-11)
 */
import type { SetType } from "@/lib/db-types";
import { db } from "@/lib/db";
import { createNamedEntityRepo } from "@/lib/named-entity-repo";
import { listLive, putRow, reorder } from "@/lib/repo";
import { newRow } from "@/lib/row";

const TABLE = "set_types";

export const setTypesRepo = createNamedEntityRepo<SetType>({
  table: db.set_types,
  tableName: TABLE,
  build: () => ({ counts_for_prs: true, sort_order: 0 }),
});

/** §7.9: ordered by `sort_order`, which is the one list that is NOT alphabetical. */
export async function listSetTypes(): Promise<SetType[]> {
  const types = await listLive(db.set_types);
  return types.sort((a, b) => a.sort_order - b.sort_order);
}

export const getSetType = setTypesRepo.get;
export const renameSetType = setTypesRepo.rename;
export const ensureSetType = setTypesRepo.ensure;

export async function createSetType(
  name: string,
  countsForPrs: boolean,
): Promise<SetType> {
  const types = await listSetTypes();
  const row = {
    ...newRow(),
    name: name.trim(),
    counts_for_prs: countsForPrs,
    sort_order: types.length,
  } as SetType;
  return putRow(db.set_types, TABLE, row);
}

export async function setCountsForPrs(id: string, countsForPrs: boolean): Promise<void> {
  const current = await setTypesRepo.get(id);
  if (!current) return;
  await putRow(db.set_types, TABLE, { ...current, counts_for_prs: countsForPrs });
}

/** Persist a new ordering, writing `sort_order` from the array index. */
export async function reorderSetTypes(ordered: SetType[]): Promise<void> {
  await reorder(db.set_types, TABLE, ordered, (row, index) => ({
    ...row,
    sort_order: index,
  }));
}

/** How many live sets use this type. Drives the delete warning (§7.9). */
export async function countSetsUsingSetType(setTypeId: string): Promise<number> {
  return db.sets
    .filter((set) => set.deleted_at === null && set.set_type_id === setTypeId)
    .count();
}

/**
 * Set counts for every rep type at once, keyed by set type id.
 * Components may not query `db` directly (AD-4).
 */
export async function countSetsPerSetType(): Promise<Record<string, number>> {
  const sets = await db.sets.filter((set) => set.deleted_at === null).toArray();
  const counts: Record<string, number> = {};
  for (const set of sets) {
    counts[set.set_type_id] = (counts[set.set_type_id] ?? 0) + 1;
  }
  return counts;
}

/**
 * Delete a set type.
 *
 * @throws when it is the last remaining type, or when it is in use and no
 * replacement was supplied.
 * @returns the number of sets that were reassigned.
 */
export async function deleteSetType(
  setTypeId: string,
  replacementId?: string,
): Promise<number> {
  const types = await listSetTypes();
  if (types.length <= 1) {
    throw new Error("You can't delete the last remaining rep type");
  }

  const affected = await db.sets
    .filter((set) => set.deleted_at === null && set.set_type_id === setTypeId)
    .toArray();

  if (affected.length > 0) {
    if (!replacementId) {
      throw new Error("Choose a replacement rep type for the existing sets");
    }
    if (replacementId === setTypeId) {
      throw new Error("The replacement must be a different rep type");
    }
    if (!types.some((type) => type.id === replacementId)) {
      throw new Error("The replacement rep type no longer exists");
    }
  }

  await db.transaction("rw", db.sets, db.set_types, db.outbox, db.meta, async () => {
    for (const set of affected) {
      await db.sets.put({ ...set, set_type_id: replacementId as string });
    }
    await setTypesRepo.remove(setTypeId);
  });

  return affected.length;
}

/**
 * Equipment (§7.9 Equipment).
 *
 * `gym_ids` empty means "available at all gyms", which is the default (§5). The
 * Exercise Picker uses this to filter by what the selected gym actually has.
 */
import type { Equipment } from "@/lib/db-types";
import { db } from "@/lib/db";
import { createNamedEntityRepo } from "@/lib/named-entity-repo";
import { listLive, putRow, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";
import { nameEquals, sortByName } from "@/lib/sort";

const TABLE = "equipment";

export const equipmentRepo = createNamedEntityRepo<Equipment>({
  table: db.equipment,
  tableName: TABLE,
  build: () => ({ gym_ids: [] }),
});

export const listEquipment = equipmentRepo.list;
export const getEquipment = equipmentRepo.get;
export const ensureEquipment = equipmentRepo.ensure;
export const renameEquipment = equipmentRepo.rename;
export const deleteEquipment = equipmentRepo.remove;

export async function createEquipment(
  name: string,
  gymIds: string[] = [],
): Promise<Equipment> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");
  const existing = await listLive(db.equipment);
  if (existing.some((item) => nameEquals(item.name, trimmed))) {
    throw new Error(`"${trimmed}" already exists`);
  }
  return putRow(db.equipment, TABLE, {
    ...newRow(),
    name: trimmed,
    gym_ids: gymIds,
  } as Equipment);
}

/**
 * Update an equipment row's name and/or gym availability.
 * An empty `gymIds` resets it to "All gyms".
 */
export async function updateEquipment(
  id: string,
  patch: { name?: string; gym_ids?: string[] },
): Promise<Equipment | undefined> {
  const current = await db.equipment.get(id);
  if (!current || current.deleted_at !== null) return undefined;

  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error("Name is required");
    const existing = await listLive(db.equipment);
    if (existing.some((item) => item.id !== id && nameEquals(item.name, trimmed))) {
      throw new Error(`"${trimmed}" already exists`);
    }
    current.name = trimmed;
  }
  if (patch.gym_ids !== undefined) current.gym_ids = patch.gym_ids;

  return putRow(db.equipment, TABLE, current);
}

/**
 * §5/§7.5: equipment is available at a gym when `gym_ids` is empty (all gyms) or
 * contains the gym.
 */
export function isAvailableAtGym(equipment: Equipment, gymId: string | null): boolean {
  if (equipment.gym_ids.length === 0) return true;
  if (!gymId) return false;
  return equipment.gym_ids.includes(gymId);
}

/**
 * Equipment available at a gym, alphabetical.
 *
 * §7.5: when no gym (or an "Other" gym) is selected the picker applies **no**
 * equipment filter, which callers get by passing `null`.
 */
export async function listEquipmentForGym(gymId: string | null): Promise<Equipment[]> {
  const all = await listLive(db.equipment);
  const filtered = gymId === null ? all : all.filter((item) => isAvailableAtGym(item, gymId));
  return sortByName(filtered, (item) => item.name);
}

export { softDeleteRowById };

/**
 * Weight plates (§7.9 Weight Plates).
 *
 * Plates have their own `unit`, independent of the profile's `weight_unit`
 * (AD-7), because a gym's plates are physical objects.
 */
import type { Plate, WeightUnit } from "@/lib/db-types";
import { db } from "@/lib/db";
import { listLive, putRow, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";

const TABLE = "plates";

/** §7.9: the list is sorted by weight descending, heaviest first. */
export async function listPlates(): Promise<Plate[]> {
  const plates = await listLive(db.plates);
  return plates.sort((a, b) => b.weight - a.weight || a.unit.localeCompare(b.unit));
}

export async function createPlate(weight: number, unit: WeightUnit): Promise<Plate> {
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new Error("Plate weight must be greater than zero");
  }
  const existing = await listLive(db.plates);
  if (existing.some((plate) => plate.weight === weight && plate.unit === unit)) {
    throw new Error(`${weight} ${unit} is already in the list`);
  }
  return putRow(db.plates, TABLE, { ...newRow(), weight, unit } as Plate);
}

export async function deletePlate(id: string): Promise<void> {
  await softDeleteRowById(db.plates, TABLE, id);
}

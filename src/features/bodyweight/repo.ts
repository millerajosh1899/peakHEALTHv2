/**
 * Body weight log (§7.1 quick entry, §8.5). AD-4: the only place that writes
 * `body_weights`.
 */
import type { BodyWeight } from "@/lib/db-types";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/dates";
import { getLive, listLive, putRow, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";

const TABLE = "body_weights";

/** All entries, oldest first, so the chart is naturally chronological. */
export async function listBodyWeights(): Promise<BodyWeight[]> {
  const rows = await listLive(db.body_weights);
  return rows.sort((a, b) => (a.measured_at < b.measured_at ? -1 : 1));
}

export const getBodyWeight = (id: string): Promise<BodyWeight | undefined> =>
  getLive(db.body_weights, id);

/**
 * Log a weight. `measuredAt` defaults to now, which is what the dashboard's
 * quick sheet uses; the A8 table view passes an explicit date.
 */
export async function logBodyWeight(
  weight: number,
  measuredAt?: string,
): Promise<BodyWeight> {
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new Error("Enter a weight greater than zero");
  }
  return putRow(db.body_weights, TABLE, {
    ...newRow(),
    measured_at: measuredAt ?? nowIso(),
    weight,
  } as BodyWeight);
}

export async function updateBodyWeight(
  id: string,
  patch: Partial<Pick<BodyWeight, "weight" | "measured_at">>,
): Promise<void> {
  const current = await getLive(db.body_weights, id);
  if (!current) return;
  if (patch.weight !== undefined && (!Number.isFinite(patch.weight) || patch.weight <= 0)) {
    throw new Error("Enter a weight greater than zero");
  }
  await putRow(db.body_weights, TABLE, { ...current, ...patch });
}

export async function deleteBodyWeight(id: string): Promise<void> {
  await softDeleteRowById(db.body_weights, TABLE, id);
}

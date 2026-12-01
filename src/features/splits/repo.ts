/**
 * Workout Splits (§7.9 Workout Splits).
 *
 * I-5 / AD-11: at most one split is active per user. Activating one deactivates
 * the others in a single transaction. The home server enforces the same rule
 * with a partial unique index (§12.2), so the repo and the server agree.
 */
import type { Split, SplitDay } from "@/lib/db-types";
import { db } from "@/lib/db";
import { getLive, listLive, softDeleteRowById } from "@/lib/repo";
import { newRow, touch } from "@/lib/row";
import { nameEquals, sortByName } from "@/lib/sort";
import { computeNextSplitDay } from "./logic/next-day";

const SPLITS = "splits";
const DAYS = "split_days";

export interface SplitDayInput {
  /** Present when editing an existing day, so its id (and history) survives. */
  id?: string;
  name: string;
  muscle_group_ids: string[];
}

export async function listSplits(): Promise<Split[]> {
  return sortByName(await listLive(db.splits), (split) => split.name);
}

export const getSplit = (id: string): Promise<Split | undefined> => getLive(db.splits, id);

/** §7.9: the one list that follows the user's configured order, not A-Z. */
export async function listSplitDays(splitId: string): Promise<SplitDay[]> {
  const days = await db.split_days
    .where("split_id")
    .equals(splitId)
    .and((row) => row.deleted === 0)
    .toArray();
  return days.sort((a, b) => a.position - b.position);
}

export async function getActiveSplit(): Promise<Split | undefined> {
  // `is_active` is a boolean and IndexedDB cannot index booleans, so seek the
  // `deleted` index and match the flag in memory.
  return db.splits
    .where("deleted")
    .equals(0)
    .and((row) => row.is_active)
    .first();
}

/** Days of the active split, in order. Empty when no split is active. */
export async function listActiveSplitDays(): Promise<SplitDay[]> {
  const active = await getActiveSplit();
  return active ? listSplitDays(active.id) : [];
}

/** A brand new split is never active on its own (§7.9). */
export async function createSplit(name: string, days: SplitDayInput[]): Promise<Split> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");
  if (days.length === 0) throw new Error("A split needs at least one day");

  const existing = await listLive(db.splits);
  if (existing.some((split) => nameEquals(split.name, trimmed))) {
    throw new Error(`"${trimmed}" already exists`);
  }

  const split = { ...newRow(), name: trimmed, is_active: false } as Split;

  await db.transaction("rw", db.splits, db.split_days, db.outbox, db.meta, async () => {
    await db.splits.put(split);
    for (const [index, day] of days.entries()) {
      await db.split_days.put({
        ...newRow(),
        split_id: split.id,
        name: day.name.trim(),
        position: index,
        muscle_group_ids: day.muscle_group_ids,
      } as SplitDay);
    }
  });

  return split;
}

/**
 * Rename a split and replace its day list.
 *
 * Days supplied with an `id` are updated in place, so workouts that reference
 * them keep their `split_day_id`; days that disappear are soft-deleted.
 */
export async function updateSplit(
  id: string,
  name: string,
  days: SplitDayInput[],
): Promise<void> {
  const split = await getLive(db.splits, id);
  if (!split) return;
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");
  if (days.length === 0) throw new Error("A split needs at least one day");

  const currentDays = await listSplitDays(id);
  const keptIds = new Set(days.map((day) => day.id).filter(Boolean) as string[]);

  await db.transaction("rw", db.splits, db.split_days, db.outbox, db.meta, async () => {
    await db.splits.put(touch({ ...split, name: trimmed }));

    for (const [index, day] of days.entries()) {
      const existing = day.id ? currentDays.find((row) => row.id === day.id) : undefined;
      await db.split_days.put({
        ...(existing ?? newRow()),
        split_id: id,
        name: day.name.trim(),
        position: index,
        muscle_group_ids: day.muscle_group_ids,
        updated_at: new Date().toISOString(),
      } as SplitDay);
    }

    for (const stale of currentDays) {
      if (!keptIds.has(stale.id)) await softDeleteRowById(db.split_days, DAYS, stale.id);
    }
  });
}

/** §7.9: activating one split deactivates the others in a single transaction. */
export async function activateSplit(id: string): Promise<void> {
  const splits = await listLive(db.splits);
  await db.transaction("rw", db.splits, db.outbox, db.meta, async () => {
    for (const split of splits) {
      const shouldBeActive = split.id === id;
      if (split.is_active !== shouldBeActive) {
        await db.splits.put(touch({ ...split, is_active: shouldBeActive }));
      }
    }
  });
}

/** Delete a split and its days. Workouts keep their `split_day_id` history. */
export async function deleteSplit(id: string): Promise<void> {
  const days = await listSplitDays(id);
  await db.transaction("rw", db.splits, db.split_days, db.outbox, db.meta, async () => {
    for (const day of days) await softDeleteRowById(db.split_days, DAYS, day.id);
    await softDeleteRowById(db.splits, SPLITS, id);
  });
}

/**
 * §8.4 — the next day to train in this split.
 *
 * The ordering rule itself is pure (`logic/next-day.ts`); this function only
 * supplies it with the split's days and the relevant completed workouts.
 */
export async function getNextSplitDay(splitId: string): Promise<SplitDay | undefined> {
  const days = await listSplitDays(splitId);
  if (days.length === 0) return undefined;

  const dayIds = new Set(days.map((day) => day.id));
  const completed = await db.workouts
    .where("deleted")
    .equals(0)
    .and(
      (workout) =>
        workout.status === "completed" &&
        workout.split_day_id !== null &&
        dayIds.has(workout.split_day_id),
    )
    .toArray();

  return computeNextSplitDay(
    days,
    completed.map((workout) => ({
      split_day_id: workout.split_day_id,
      started_at: workout.started_at,
    })),
  );
}

/** Convenience for the Start Workout screen: the next day of the active split. */
export async function getNextDayForActiveSplit(): Promise<SplitDay | undefined> {
  const active = await getActiveSplit();
  return active ? getNextSplitDay(active.id) : undefined;
}

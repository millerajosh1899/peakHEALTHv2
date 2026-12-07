import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";

/**
 * D-18: the v2 migration back-fills the indexable `deleted` flag from
 * `deleted_at` on every synced table. This test builds a **v1** database by hand,
 * then opens the app's `PeakHealthDB` (which declares v2) so the real upgrade
 * runs, and asserts the flag is set correctly and the index actually works.
 *
 * A v1 schema has no `deleted` column, so an un-upgraded row reaches v2 without it
 * and would be invisible to `where("deleted").equals(0)` — which is exactly what
 * this pins against.
 */

/** Enough of the v1 schema to prove the migration. */
const V1_STORES = {
  gyms: "id, user_id, name, deleted_at",
  sets: "id, user_id, workout_exercise_id, position, set_type_id, deleted_at",
};

describe("v2 migration back-fills `deleted` (D-18)", () => {
  beforeEach(async () => {
    await db.delete();
  });

  it("sets 0 for live rows and 1 for soft-deleted rows, and the index filters", async () => {
    const v1 = new Dexie("peakhealth");
    v1.version(1).stores(V1_STORES);
    await v1.open();

    const deletedAt = "2026-01-01T00:00:00.000Z";
    await v1.table("gyms").bulkPut([
      { id: "g-live", user_id: "local", name: "Live Gym", deleted_at: null },
      { id: "g-dead", user_id: "local", name: "Dead Gym", deleted_at: deletedAt },
    ]);
    await v1.table("sets").bulkPut([
      {
        id: "s-live",
        user_id: "local",
        workout_exercise_id: "we-1",
        position: 1,
        set_type_id: "st-1",
        deleted_at: null,
      },
      {
        id: "s-dead",
        user_id: "local",
        workout_exercise_id: "we-1",
        position: 2,
        set_type_id: "st-1",
        deleted_at: deletedAt,
      },
    ]);
    v1.close();

    // Opening the app DB at v2 triggers the real upgrade.
    await db.open();

    const gyms = await db.gyms.toArray();
    expect(gyms.find((gym) => gym.id === "g-live")?.deleted).toBe(0);
    expect(gyms.find((gym) => gym.id === "g-dead")?.deleted).toBe(1);

    const sets = await db.sets.toArray();
    expect(sets.find((set) => set.id === "s-live")?.deleted).toBe(0);
    expect(sets.find((set) => set.id === "s-dead")?.deleted).toBe(1);

    // The index is what the whole migration exists for.
    expect((await db.gyms.where("deleted").equals(0).toArray()).map((gym) => gym.id)).toEqual([
      "g-live",
    ]);
    expect((await db.sets.where("deleted").equals(0).toArray()).map((set) => set.id)).toEqual([
      "s-live",
    ]);
  });

  it("keeps `deleted_at` intact through the migration", async () => {
    const v1 = new Dexie("peakhealth");
    v1.version(1).stores(V1_STORES);
    await v1.open();

    const deletedAt = "2026-01-01T00:00:00.000Z";
    await v1.table("gyms").bulkPut([
      { id: "g-dead", user_id: "local", name: "Dead Gym", deleted_at: deletedAt },
    ]);
    v1.close();

    await db.open();

    const gym = await db.gyms.get("g-dead");
    expect(gym?.deleted_at).toBe(deletedAt);
    expect(gym?.deleted).toBe(1);
  });
});

describe("v3 migration back-fills superset_id (D-27)", () => {
  beforeEach(async () => {
    await db.delete();
  });

  it("sets superset_id to null on existing workout_exercises rows", async () => {
    const v2 = new Dexie("peakhealth");
    v2.version(2).stores({
      workout_exercises: "id, user_id, workout_id, exercise_id, position, deleted, deleted_at",
    });
    await v2.open();
    await v2.table("workout_exercises").bulkPut([
      {
        id: "we-1",
        user_id: "local",
        workout_id: "w-1",
        exercise_id: "ex-1",
        position: 0,
        deleted: 0,
        deleted_at: null,
      },
    ]);
    v2.close();

    await db.open();

    const link = await db.workout_exercises.get("we-1");
    expect(link?.superset_id).toBeNull();
  });
});

/**
 * v4 (v3 Phase 2): the old cloud connection is retired. A device that was
 * mirroring drops back to local-only and is asked for a server once; every row
 * the user owns — and the whole outbox — survives untouched.
 */
describe("v4 migration retires the legacy cloud connection (v3 Phase 2)", () => {
  /** Only the stores the migration touches, plus one row in each to prove it spares them. */
  const PARTIAL_V3_STORES = {
    meta: "key",
    gyms: "id, user_id, name, deleted, deleted_at",
    outbox: "id, table, row_id, queued_at",
  };

  /** The retired keys exactly as a v2 device left them on disk. */
  const LEGACY_KEYS = ["supabaseUrl", "supabaseAnonKey", "lastPulledAt"];

  async function seedV3(meta: Array<{ key: string; value: string }>): Promise<void> {
    const v3 = new Dexie("peakhealth");
    v3.version(3).stores(PARTIAL_V3_STORES);
    await v3.open();
    await v3.table("meta").bulkPut(meta);
    await v3.table("gyms").put({
      id: "g-1",
      user_id: "local",
      name: "Home Gym",
      deleted: 0,
      deleted_at: null,
    });
    await v3.table("outbox").put({
      id: "o-1",
      table: "gyms",
      row_id: "g-1",
      op: "put",
      payload: "{}",
      queued_at: "2026-01-01T00:00:00.000Z",
    });
    v3.close();
  }

  beforeEach(async () => {
    await db.delete();
  });

  it("converts a syncing device to local-only, flags setup and keeps the data", async () => {
    await seedV3([
      { key: "storageMode", value: "supabase" },
      { key: "supabaseUrl", value: "https://abc.supabase.co" },
      { key: "supabaseAnonKey", value: "anon-key" },
      { key: "lastPulledAt", value: "2026-01-01T00:00:00.000Z" },
      { key: "seeded", value: "1" },
    ]);

    await db.open();

    const meta = new Map((await db.meta.toArray()).map((entry) => [entry.key, entry.value]));
    expect(meta.get("storageMode")).toBe("local");
    expect(meta.get("needsServerSetup")).toBe("1");

    for (const key of LEGACY_KEYS) {
      expect(meta.has(key)).toBe(false);
    }
    // Unrelated bookkeeping is not collateral damage.
    expect(meta.get("seeded")).toBe("1");

    expect(await db.gyms.get("g-1")).toMatchObject({ name: "Home Gym" });
    expect(await db.outbox.count()).toBe(1);
  });

  it("leaves a device that never enabled sync alone", async () => {
    await seedV3([{ key: "storageMode", value: "local" }]);

    await db.open();

    const meta = new Map((await db.meta.toArray()).map((entry) => [entry.key, entry.value]));
    expect(meta.get("storageMode")).toBe("local");
    // No banner for someone who never used the cloud.
    expect(meta.has("needsServerSetup")).toBe(false);
  });
});

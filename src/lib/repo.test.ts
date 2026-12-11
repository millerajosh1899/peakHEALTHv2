import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import type { Gym } from "./db-types";
import { listLive, putRow, reorder, softDeleteRowById } from "./repo";
import { newRow } from "./row";

/**
 * Regression tests for the repository write path.
 *
 * These exist because of a real bug: `putRow` opened a transaction scoped to
 * `[table, outbox]`, but `enqueueOutbox` reads the storage mode from `meta`.
 * IndexedDB rejects a read from a store outside the transaction's scope with
 * `NotFoundError: The specified object store was not found`, which broke **every
 * write in the app** — including "Begin workout".
 *
 * The fix declares `meta` in every write transaction. These tests fail loudly if
 * that ever regresses, because fake-indexeddb enforces the same scoping rules as
 * a real browser.
 */
function gym(name: string): Gym {
  return { ...newRow(), name } as Gym;
}

describe("repo write transactions", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("putRow writes the row without a NotFoundError", async () => {
    const row = gym("Home Gym");
    await expect(putRow(db.gyms, "gyms", row)).resolves.toBeDefined();
    expect(await db.gyms.get(row.id)).toMatchObject({ name: "Home Gym" });
  });

  it("putRow bumps updated_at", async () => {
    const row = gym("Home Gym");
    const saved = await putRow(db.gyms, "gyms", {
      ...row,
      updated_at: "2000-01-01T00:00:00.000Z",
    });
    expect(saved.updated_at).not.toBe("2000-01-01T00:00:00.000Z");
  });

  it("softDeleteRowById soft-deletes without a NotFoundError", async () => {
    const row = gym("Home Gym");
    await putRow(db.gyms, "gyms", row);

    await expect(softDeleteRowById(db.gyms, "gyms", row.id)).resolves.toBeUndefined();

    const stored = await db.gyms.get(row.id);
    expect(stored?.deleted_at).not.toBeNull();
    // I-3: soft-deleted rows disappear from every read.
    expect(await listLive(db.gyms)).toHaveLength(0);
  });

  it("soft-deletes a row that is listed but carries a stray deleted_at", async () => {
    // The row is visible (the `deleted` flag is what every query filters on), so
    // a delete that trusted `deleted_at` alone did nothing the user could see.
    const row = { ...gym("Home Gym"), deleted_at: "2026-01-01T00:00:00.000Z", deleted: 0 as const };
    await db.gyms.put(row);
    expect(await listLive(db.gyms)).toHaveLength(1);

    await softDeleteRowById(db.gyms, "gyms", row.id);

    expect((await db.gyms.get(row.id))?.deleted).toBe(1);
  });

  it("reorder writes every row without a NotFoundError", async () => {
    const first = await putRow(db.gyms, "gyms", gym("A"));
    const second = await putRow(db.gyms, "gyms", gym("B"));

    await expect(
      reorder(db.gyms, "gyms", [second, first], (row, index) => ({ ...row, name: `${index}` })),
    ).resolves.toBeUndefined();

    expect((await db.gyms.get(second.id))?.name).toBe("0");
    expect((await db.gyms.get(first.id))?.name).toBe("1");
  });

  it("does not queue outbox rows in local-only mode", async () => {
    await putRow(db.gyms, "gyms", gym("Home Gym"));
    expect(await db.outbox.count()).toBe(0);
  });

  it("queues exactly one outbox row per write when syncing is enabled", async () => {
    // Switching to server mode is what makes the outbox active (see
    // `enqueueOutbox`), and it proves `meta` really is read inside the
    // transaction — the exact operation that used to throw.
    await db.meta.put({ key: "storageMode", value: "server" });

    const row = gym("Home Gym");
    await putRow(db.gyms, "gyms", row);

    const entries = await db.outbox.toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ table: "gyms", row_id: row.id, op: "put" });
    expect(JSON.parse(entries[0].payload)).toMatchObject({ name: "Home Gym" });
  });
});

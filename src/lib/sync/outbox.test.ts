import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  enqueueOutbox,
  getStorageMode,
  pendingOutboxCount,
  setStorageMode,
} from "./outbox";

/**
 * The outbox queue and the mode that arms it.
 *
 * These replace the old cloud-connection tests: the mode is now `local` |
 * `server`, and local-only must never accumulate an outbox row.
 */
describe("storage mode and the outbox", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("defaults to local mode", async () => {
    expect(await getStorageMode()).toBe("local");
  });

  it("round-trips server mode", async () => {
    await setStorageMode("server");
    expect(await getStorageMode()).toBe("server");
  });

  it("treats an unrecognised stored value as local", async () => {
    await db.meta.put({ key: "storageMode", value: "something-else" });
    expect(await getStorageMode()).toBe("local");
  });

  it("queues nothing in local mode", async () => {
    await enqueueOutbox("gyms", "g-1", "put", { id: "g-1", name: "Home Gym" });

    expect(await pendingOutboxCount()).toBe(0);
  });

  it("queues one row per write in server mode, with the payload serialised", async () => {
    await setStorageMode("server");

    await enqueueOutbox("gyms", "g-1", "put", { id: "g-1", name: "Home Gym" });

    expect(await pendingOutboxCount()).toBe(1);
    const entries = await db.outbox.toArray();
    expect(entries[0]).toMatchObject({ table: "gyms", row_id: "g-1", op: "put" });
    expect(JSON.parse(entries[0].payload)).toEqual({ id: "g-1", name: "Home Gym" });
  });
});

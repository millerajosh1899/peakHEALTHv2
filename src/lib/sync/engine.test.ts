import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import {
  getAuthToken,
  getAuthUser,
  getPullCursor,
  getSyncIssues,
  setAuthToken,
  setAuthUser,
} from "@/lib/meta";
import { setStorageMode } from "./outbox";
import { createSyncEngine } from "./engine";
import { ApiError, type ServerClient } from "./serverClient";
import type { PullResponse, PushResponse, SyncChange } from "./apiTypes";

/**
 * The PR boards are derived data rebuilt after a pull (PR-11). They are mocked
 * here: the board maths has its own suite, and what this file asserts is that
 * the engine calls it with the right exercise ids.
 */
vi.mock("@/features/prs/repo", () => ({
  rebuildBoardsForExercises: vi.fn(async () => {}),
}));

import { rebuildBoardsForExercises } from "@/features/prs/repo";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** A strictly increasing ISO timestamp, so queue order is explicit. */
const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, n)).toISOString();

function gymRow(id: string) {
  return {
    id,
    user_id: "local",
    created_at: at(0),
    updated_at: at(0),
    deleted_at: null,
    deleted: 0,
    name: `Gym ${id}`,
  };
}

function setRow(id: string, updatedAt = at(0)) {
  return {
    id,
    user_id: "local",
    created_at: at(0),
    updated_at: updatedAt,
    deleted_at: null,
    deleted: 0,
    workout_exercise_id: "we-1",
    position: 0,
    set_type_id: "st-1",
    weight: 135,
    reps: 5,
    completed: true,
  };
}

function setChange(id: string, updatedAt = at(0)): SyncChange {
  return { table: "sets", row: setRow(id, updatedAt) };
}

/** Put one entry in the outbox, bypassing the mode gate the app write path uses. */
async function queue(table: string, row: Record<string, unknown>, queuedAt: string) {
  await db.outbox.add({
    id: `${table}-${String(row.id)}`,
    table,
    row_id: String(row.id),
    op: "put",
    payload: JSON.stringify(row),
    queued_at: queuedAt,
  });
}

// ---------------------------------------------------------------------------
// Fake client
// ---------------------------------------------------------------------------

interface FakeClient extends ServerClient {
  pushCalls: SyncChange[][];
  pullCalls: Array<{ cursor: number; limit: number }>;
}

function fakeClient(
  handlers: {
    push?: (changes: SyncChange[]) => Promise<PushResponse>;
    pull?: (cursor: number, limit: number) => Promise<PullResponse>;
  } = {},
): FakeClient {
  const pushCalls: SyncChange[][] = [];
  const pullCalls: Array<{ cursor: number; limit: number }> = [];

  const client: ServerClient = {
    baseUrl: "https://api.test",
    health: async () => ({ ok: true, db: true, version: "1.0.0" }),
    login: async () => {
      throw new Error("login is not used by the sync engine");
    },
    logout: async () => {},
    me: async () => {
      throw new Error("me is not used by the sync engine");
    },
    // Planner P4: the engine never asks for a plan.
    aiStatus: async () => ({ busy: false, activeKind: null, startedAt: null }),
    createPlan: async () => {
      throw new Error("createPlan is not used by the sync engine");
    },
    planLoad: async () => {
      throw new Error("planLoad is not used by the sync engine");
    },
    plans: async () => [],
    plan: async () => {
      throw new Error("plan is not used by the sync engine");
    },
    setPlanStatus: async () => {},
    push: async (changes) => {
      pushCalls.push(changes);
      if (handlers.push) return handlers.push(changes);
      return { accepted: changes.map((change) => String(change.row.id)), stale: [], rejected: [] };
    },
    pull: async (cursor, limit = 500) => {
      pullCalls.push({ cursor, limit });
      if (handlers.pull) return handlers.pull(cursor, limit);
      return { changes: [], nextCursor: cursor, hasMore: false };
    },
    uploadAvatar: async () => ({ avatarVersion: 0 }),
    getAvatar: async () => new Blob([]),
    deleteAvatar: async () => {},
    askCoach: async () => {
      throw new Error("askCoach is not used by the sync engine");
    },
    coachMessages: async () => [],
  };

  return Object.assign(client, { pushCalls, pullCalls });
}

const engineWith = (client: ServerClient) =>
  createSyncEngine({ getClient: async () => client });

beforeEach(async () => {
  vi.mocked(rebuildBoardsForExercises).mockClear();
  await db.delete();
  await db.open();
  await setStorageMode("server");
  await setAuthToken("token-1");
});

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

describe("push", () => {
  it("sends in SYNC_TABLES order, in batches of at most 200", async () => {
    // 450 sets plus two gyms: 3 batches, and gyms go first because they come
    // before `sets` in the table order (foreign-key order).
    await queue("gyms", gymRow("g-1"), at(1000));
    await queue("gyms", gymRow("g-2"), at(1001));
    for (let index = 0; index < 450; index += 1) {
      await queue("sets", setRow(`set-${index}`), at(index));
    }

    const client = fakeClient();
    await engineWith(client).sync();

    expect(client.pushCalls.map((batch) => batch.length)).toEqual([200, 200, 52]);
    expect(client.pushCalls[0][0].table).toBe("gyms");
    expect(client.pushCalls[0][2].table).toBe("sets");
    expect(await db.outbox.count()).toBe(0);
  });

  it("clears accepted, stale and rejected rows, and records only the rejections", async () => {
    await queue("gyms", gymRow("g-ok"), at(1));
    await queue("gyms", gymRow("g-old"), at(2));
    await queue("gyms", gymRow("g-bad"), at(3));

    const client = fakeClient({
      push: async () => ({
        accepted: ["g-ok"],
        stale: ["g-old"],
        rejected: [{ id: "g-bad", table: "gyms", reason: "A gym with that name exists" }],
      }),
    });

    await engineWith(client).sync();

    expect(await db.outbox.count()).toBe(0);

    const issues = await getSyncIssues();
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      table: "gyms",
      id: "g-bad",
      reason: "A gym with that name exists",
    });
    expect(issues[0].at).toBeTruthy();
  });

  it("keeps entries the server did not mention", async () => {
    await queue("gyms", gymRow("g-a"), at(1));
    await queue("gyms", gymRow("g-b"), at(2));

    const client = fakeClient({
      push: async () => ({ accepted: ["g-a"], stale: [], rejected: [] }),
    });

    await engineWith(client).sync();

    const remaining = await db.outbox.toArray();
    expect(remaining.map((entry) => entry.row_id)).toEqual(["g-b"]);
  });

  it("drops an unreadable payload as an issue instead of wedging the queue", async () => {
    await db.outbox.add({
      id: "o-broken",
      table: "gyms",
      row_id: "g-x",
      op: "put",
      payload: "{not json",
      queued_at: at(1),
    });

    const client = fakeClient();
    await engineWith(client).sync();

    expect(await db.outbox.count()).toBe(0);
    expect((await getSyncIssues())[0]).toMatchObject({ table: "gyms", id: "g-x" });
    // Nothing valid was queued, so nothing was pushed.
    expect(client.pushCalls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

describe("pull", () => {
  it("walks every page, persisting the cursor after each one", async () => {
    const pages: PullResponse[] = [
      { changes: [setChange("s-1")], nextCursor: 10, hasMore: true },
      { changes: [setChange("s-2")], nextCursor: 20, hasMore: true },
      { changes: [setChange("s-3")], nextCursor: 30, hasMore: false },
    ];
    let page = 0;

    const client = fakeClient({ pull: async () => pages[page++] });
    await engineWith(client).sync();

    // Each later call used the previous page's cursor, which is the proof the
    // cursor was saved between pages rather than only at the end.
    expect(client.pullCalls.map((call) => call.cursor)).toEqual([0, 10, 20]);
    expect(client.pullCalls.every((call) => call.limit === 500)).toBe(true);
    expect(await getPullCursor()).toBe(30);
    expect((await db.sets.toArray()).map((row) => row.id).sort()).toEqual([
      "s-1",
      "s-2",
      "s-3",
    ]);
  });

  it("starts from the stored cursor", async () => {
    const client = fakeClient({ pull: async (cursor) => ({ changes: [], nextCursor: cursor, hasMore: false }) });
    await db.meta.put({ key: "pullCursor", value: "1234" });

    await engineWith(client).sync();

    expect(client.pullCalls[0].cursor).toBe(1234);
  });

  it("keeps the newer row (last write wins on updated_at)", async () => {
    await db.table("sets").put({
      ...setRow("s-1", "2026-09-01T00:00:00.000Z"),
      weight: 315,
    });

    const client = fakeClient({
      pull: async () => ({
        changes: [setChange("s-1", "2026-01-01T00:00:00.000Z")],
        nextCursor: 1,
        hasMore: false,
      }),
    });

    await engineWith(client).sync();

    const stored = await db.sets.get("s-1");
    expect(stored?.weight).toBe(315);
    expect(stored?.updated_at).toBe("2026-09-01T00:00:00.000Z");
  });

  it("rebuilds the PR board of the exercise a pulled set belongs to (PR-11)", async () => {
    await db.table("workout_exercises").put({
      id: "we-1",
      user_id: "local",
      created_at: at(0),
      updated_at: at(0),
      deleted_at: null,
      deleted: 0,
      workout_id: "w-1",
      exercise_id: "ex-1",
      position: 0,
      superset_id: null,
      notes: "",
    });

    const client = fakeClient({
      pull: async () => ({ changes: [setChange("s-1")], nextCursor: 1, hasMore: false }),
    });

    await engineWith(client).sync();

    expect(rebuildBoardsForExercises).toHaveBeenCalledWith(["ex-1"]);
  });

  it("stops when the cursor stops advancing even if hasMore is set", async () => {
    let calls = 0;
    const client = fakeClient({
      pull: async () => {
        calls += 1;
        // A misbehaving server: claims more, never advances.
        return { changes: [], nextCursor: 0, hasMore: true };
      },
    });

    await engineWith(client).sync();

    expect(calls).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Gates, failures and the single-flight guard
// ---------------------------------------------------------------------------

describe("gating and failures", () => {
  it("does nothing in local mode", async () => {
    await setStorageMode("local");
    await queue("gyms", gymRow("g-1"), at(1));

    const client = fakeClient();
    const engine = engineWith(client);
    await engine.sync();

    expect(client.pushCalls).toHaveLength(0);
    expect(client.pullCalls).toHaveLength(0);
    expect(engine.getState().status).toBe("idle");
    expect(await db.outbox.count()).toBe(1);
  });

  it("reports signed_out without a token and touches nothing", async () => {
    await setAuthToken(null);
    await queue("gyms", gymRow("g-1"), at(1));

    const client = fakeClient();
    const engine = engineWith(client);
    await engine.sync();

    expect(engine.getState()).toEqual({ status: "signed_out" });
    expect(client.pushCalls).toHaveLength(0);
    expect(await db.outbox.count()).toBe(1);
  });

  it("signs out on 401, clears the token, and keeps every row", async () => {
    await setAuthUser({ id: "u-1", username: "josh", displayName: "Josh" });
    await db.table("gyms").put(gymRow("g-1"));
    await queue("gyms", gymRow("g-2"), at(1));

    const client = fakeClient({
      push: async () => {
        throw new ApiError("unauthorized", { status: 401, code: "unauthorized" });
      },
    });

    const engine = engineWith(client);
    await engine.sync();

    expect(engine.getState()).toEqual({ status: "signed_out" });
    expect(await getAuthToken()).toBeNull();
    // Data survives, and the cached user is deliberately kept for the re-sign-in.
    expect(await db.outbox.count()).toBe(1);
    expect(await db.gyms.count()).toBe(1);
    expect(await getAuthUser()).toMatchObject({ username: "josh" });
  });

  it("keeps the outbox and reports the reason when the network is down", async () => {
    await queue("gyms", gymRow("g-1"), at(1));

    const client = fakeClient({
      push: async () => {
        throw new ApiError("offline");
      },
    });

    const engine = engineWith(client);
    await engine.sync();

    expect(engine.getState()).toEqual({ status: "error", error: "offline" });
    expect(await db.outbox.count()).toBe(1);
  });

  it("shares one pass between concurrent triggers", async () => {
    await queue("gyms", gymRow("g-1"), at(1));

    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const client = fakeClient({
      push: async (changes) => {
        await gate;
        return { accepted: changes.map((change) => String(change.row.id)), stale: [], rejected: [] };
      },
    });

    const engine = engineWith(client);
    const first = engine.sync();
    const second = engine.sync();
    release?.();
    await Promise.all([first, second]);

    expect(client.pushCalls).toHaveLength(1);
  });

  it("notifies subscribers when the status changes", async () => {
    const client = fakeClient();
    const engine = engineWith(client);
    const seen: string[] = [];
    const stop = engine.subscribe(() => seen.push(engine.getState().status));

    await engine.sync();

    stop();
    expect(seen).toContain("syncing");
    expect(seen.at(-1)).toBe("idle");
  });
});

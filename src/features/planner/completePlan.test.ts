import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { setAuthToken, setServerUrl } from "@/lib/meta";
import type { ServerClient } from "@/lib/sync/serverClient";
import { markPlanCompleted } from "./completePlan";

/**
 * P5.1: finishing a plan's workout sends one status call, and never more than a
 * retry. A local-only device sends nothing.
 */
function fakeClient(setPlanStatus: ServerClient["setPlanStatus"]): ServerClient {
  return { baseUrl: "https://server.test", setPlanStatus } as unknown as ServerClient;
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("markPlanCompleted", () => {
  it("sends 'completed' for the plan", async () => {
    await setServerUrl("https://server.test");
    await setAuthToken("token-1");
    const setPlanStatus = vi.fn(async () => undefined);

    const done = await markPlanCompleted("plan-1", () => fakeClient(setPlanStatus));

    expect(done).toBe(true);
    expect(setPlanStatus).toHaveBeenCalledWith("plan-1", { status: "completed" });
  });

  it("does nothing on a device with no server or no token", async () => {
    const setPlanStatus = vi.fn(async () => undefined);
    const createClient = vi.fn(() => fakeClient(setPlanStatus));

    expect(await markPlanCompleted("plan-1", createClient)).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("retries once and then stays quiet", async () => {
    await setServerUrl("https://server.test");
    await setAuthToken("token-1");
    const setPlanStatus = vi.fn(async () => {
      throw new Error("offline");
    });

    expect(await markPlanCompleted("plan-1", () => fakeClient(setPlanStatus))).toBe(false);
    expect(setPlanStatus).toHaveBeenCalledTimes(2);
  });
});

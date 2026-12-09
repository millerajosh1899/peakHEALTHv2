import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_ACTIVITY_STORAGE_KEY,
  adoptAiActivity,
  beginAiActivity,
  clearAiActivity,
  endAiActivity,
  getAiActivity,
  isActivityStale,
  reconcileAiActivity,
  resetAiActivityForTests,
  startAiStatusPolling,
} from "./aiBusy";

/**
 * P4.0: the one AI lock Coach and Planner share. The server runs one request per
 * athlete, so these tests pin the rules that keep the two sub-tabs honest.
 */
describe("the shared AI activity", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    resetAiActivityForTests();
  });

  it("records a request, persists it, and clears only for its own key", () => {
    const first = beginAiActivity("coach");

    expect(getAiActivity()).toEqual(first);
    expect(JSON.parse(window.sessionStorage.getItem(AI_ACTIVITY_STORAGE_KEY) ?? "{}")).toMatchObject(
      { kind: "coach", requestKey: first.requestKey },
    );

    // A settle from a different request must not free the lock.
    endAiActivity("some-other-key");
    expect(getAiActivity()?.requestKey).toBe(first.requestKey);

    endAiActivity(first.requestKey);
    expect(getAiActivity()).toBeNull();
    expect(window.sessionStorage.getItem(AI_ACTIVITY_STORAGE_KEY)).toBeNull();
  });

  it("reads a request that survived a reload", () => {
    const stored = {
      kind: "planner",
      startedAt: Date.now(),
      requestKey: "planner-reload",
    };
    window.sessionStorage.setItem(AI_ACTIVITY_STORAGE_KEY, JSON.stringify(stored));
    resetAiActivityForTests();
    window.sessionStorage.setItem(AI_ACTIVITY_STORAGE_KEY, JSON.stringify(stored));

    expect(getAiActivity()).toEqual(stored);
  });

  it("treats an entry older than 120 s as dead", () => {
    const old = {
      kind: "coach" as const,
      startedAt: Date.now() - 121_000,
      requestKey: "stale",
    };
    window.sessionStorage.setItem(AI_ACTIVITY_STORAGE_KEY, JSON.stringify(old));
    resetAiActivityForTests();
    window.sessionStorage.setItem(AI_ACTIVITY_STORAGE_KEY, JSON.stringify(old));

    expect(isActivityStale(old)).toBe(true);
    expect(getAiActivity()).toBeNull();
    expect(window.sessionStorage.getItem(AI_ACTIVITY_STORAGE_KEY)).toBeNull();
  });

  it("adopting a conflict keeps the request's original start time", () => {
    const started = beginAiActivity("coach");
    vi.useFakeTimers();
    vi.setSystemTime(new Date(started.startedAt + 5_000));

    const adopted = adoptAiActivity("planner");

    expect(adopted.kind).toBe("planner");
    expect(adopted.startedAt).toBe(started.startedAt);
    // The old request cannot clear the adopted lock.
    endAiActivity(started.requestKey);
    expect(getAiActivity()?.kind).toBe("planner");
    vi.useRealTimers();
  });

  it("reconciles with the server: free clears, busy adopts the named kind", async () => {
    beginAiActivity("coach");

    await reconcileAiActivity(async () => ({ busy: false, activeKind: null }));
    expect(getAiActivity()).toBeNull();

    beginAiActivity("coach");
    await reconcileAiActivity(async () => ({ busy: true, activeKind: "planner" }));
    expect(getAiActivity()?.kind).toBe("planner");
  });

  it("leaves the state alone when the status call fails", async () => {
    const activity = beginAiActivity("planner");

    await reconcileAiActivity(async () => {
      throw new Error("offline");
    });

    expect(getAiActivity()?.requestKey).toBe(activity.requestKey);
  });

  it("polls after a 409 until the server reports free, then stops", async () => {
    beginAiActivity("coach");
    const probe = vi
      .fn()
      .mockResolvedValueOnce({ busy: true, activeKind: "coach" })
      .mockResolvedValue({ busy: false, activeKind: null });

    const stop = startAiStatusPolling(probe, { intervalMs: 5, maxMs: 200 });
    await new Promise((resolve) => setTimeout(resolve, 40));
    stop();

    expect(probe.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(getAiActivity()).toBeNull();
  });

  it("stops polling at the maximum wait even while the server stays busy", async () => {
    beginAiActivity("planner");
    const probe = vi.fn(async () => ({ busy: true, activeKind: "planner" as const }));

    const stop = startAiStatusPolling(probe, { intervalMs: 5, maxMs: 20 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const calls = probe.mock.calls.length;
    stop();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(calls).toBeGreaterThanOrEqual(2);
    expect(probe.mock.calls.length).toBe(calls);
    // Still busy: the state is not a lie, it is the truth the server gave us.
    expect(getAiActivity()?.kind).toBe("planner");
    clearAiActivity();
  });
});

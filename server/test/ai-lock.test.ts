import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AI_LOCK_GRACE_MS,
  COACH_TIMEOUT_MS,
  AiLock,
  aiBusyExtra,
} from "../src/ai/aiLock.ts";

test("lock: acquire, block a second request, release by requestId", () => {
  let now = 1_000_000;
  const lock = new AiLock({ staleAfterMs: 105_000, now: () => now });
  const first = lock.tryAcquire("user-a", "coach");
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const second = lock.tryAcquire("user-a", "planner");
  assert.equal(second.ok, false);
  if (!second.ok) {
    assert.equal(second.active.kind, "coach");
    assert.equal(second.active.startedAt, now);
  }

  lock.release("user-a", "wrong-request-id");
  assert.equal(lock.status("user-a").busy, true);

  lock.release("user-a", first.requestId);
  assert.equal(lock.status("user-a").busy, false);
  assert.equal(lock.status("user-a").activeKind, null);
});

test("lock: per-user isolation", () => {
  const lock = new AiLock({ staleAfterMs: 105_000, now: () => 10_000 });
  const a = lock.tryAcquire("user-a", "planner");
  assert.equal(a.ok, true);
  const b = lock.tryAcquire("user-b", "coach");
  assert.equal(b.ok, true);
  assert.equal(lock.status("user-a").activeKind, "planner");
  assert.equal(lock.status("user-b").activeKind, "coach");
});

test("lock: a stale entry is treated as free", () => {
  let now = 1_000;
  const lock = new AiLock({ staleAfterMs: 105_000, now: () => now });
  const first = lock.tryAcquire("user-a", "coach");
  assert.equal(first.ok, true);
  now += 104_999;
  assert.equal(lock.tryAcquire("user-a", "planner").ok, false);
  now += 1;
  const fresh = lock.tryAcquire("user-a", "planner");
  assert.equal(fresh.ok, true);
});

test("lock: status reports busy, active kind and start time", () => {
  let now = 5_000;
  const lock = new AiLock({ staleAfterMs: 200_000, now: () => now });
  assert.deepEqual(lock.status("user-a"), { busy: false, activeKind: null, startedAt: null });
  lock.tryAcquire("user-a", "planner");
  assert.deepEqual(lock.status("user-a"), {
    busy: true,
    activeKind: "planner",
    startedAt: 5_000,
  });
});

test("lock: the new acquire takes over an expired entry", () => {
  let now = 0;
  const lock = new AiLock({ staleAfterMs: 100, now: () => now });
  lock.tryAcquire("user-a", "coach");
  now = 150;
  const next = lock.tryAcquire("user-a", "planner");
  assert.equal(next.ok, true);
  assert.equal(lock.status("user-a").activeKind, "planner");
});

test("busy extra: retryAfterSeconds is computed with a minimum of 3", () => {
  const now = 10_000;
  const early = aiBusyExtra({ kind: "coach", startedAt: now }, 45_000, now);
  assert.equal(early.activeKind, "coach");
  assert.equal(early.retryAfterSeconds, 90);

  const almostDone = aiBusyExtra(
    { kind: "planner", startedAt: now },
    45_000,
    now + 44_500,
  );
  assert.equal(almostDone.activeKind, "planner");
  assert.equal(almostDone.retryAfterSeconds, 3);

  const over = aiBusyExtra({ kind: "planner", startedAt: now }, 45_000, now + 100_000);
  assert.equal(over.retryAfterSeconds, 3);
});

test("constants: coach timeout and grace value", () => {
  assert.equal(COACH_TIMEOUT_MS, 90_000);
  assert.equal(AI_LOCK_GRACE_MS, 15_000);
});

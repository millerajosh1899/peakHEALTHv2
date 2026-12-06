import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCoachPayload, extractAnswer } from "../src/coach-payload.ts";
import { todayInTimeZone, startOfDayInTimeZone } from "../src/time.ts";
import { LoginRateLimiter } from "../src/rate-limit.ts";

test("payload carries every field the coach workflow needs", () => {
  const payload = buildCoachPayload({
    sessionToken: "token",
    userId: "user-1",
    displayName: "Josh",
    today: "2026-12-06",
    weightUnit: "kg",
    question: "How is my bench trending?",
    history: [{ role: "user", text: "hi" }],
  });
  assert.deepEqual(payload, {
    sessionToken: "token",
    userId: "user-1",
    displayName: "Josh",
    today: "2026-12-06",
    weightUnit: "kg",
    question: "How is my bench trending?",
    history: [{ role: "user", text: "hi" }],
    kind: "question",
  });
});

test("answer extraction handles the shapes n8n returns", () => {
  assert.equal(extractAnswer({ answer: " A " }), "A");
  assert.equal(extractAnswer([{ answer: "from array" }]), "from array");
  assert.equal(extractAnswer({ text: "plain" }), "plain");
  assert.equal(extractAnswer({ output: "node output" }), "node output");
  assert.equal(extractAnswer({ json: { answer: "nested" } }), "nested");
  assert.equal(extractAnswer("just a string"), "just a string");
  assert.equal(extractAnswer({ answer: "   " }), null);
  assert.equal(extractAnswer({ nope: 1 }), null);
  assert.equal(extractAnswer(null), null);
});

test("today is the calendar date in the configured zone", () => {
  const at = new Date("2026-12-06T02:30:00.000Z");
  assert.equal(todayInTimeZone("America/New_York", at), "2026-12-05");
  assert.equal(todayInTimeZone("UTC", at), "2026-12-06");
  assert.equal(
    startOfDayInTimeZone("America/New_York", new Date("2026-12-06T18:00:00.000Z")),
    "2026-12-06T05:00:00.000Z",
  );
});

test("login limiter blocks after ten failures and clears on success", () => {
  const limiter = new LoginRateLimiter(10, 60_000);
  for (let attempt = 0; attempt < 10; attempt += 1) limiter.recordFailure("k");
  assert.equal(limiter.isLimited("k"), true);
  limiter.clear("k");
  assert.equal(limiter.isLimited("k"), false);

  // The window resets the counter.
  for (let attempt = 0; attempt < 10; attempt += 1) limiter.recordFailure("w", 1_000);
  assert.equal(limiter.isLimited("w", 1_000), true);
  assert.equal(limiter.isLimited("w", 200_000), false);
});

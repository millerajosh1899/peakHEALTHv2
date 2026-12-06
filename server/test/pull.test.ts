import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PULL_DEFAULT_LIMIT,
  PULL_MAX_LIMIT,
  buildPullPage,
  parseCursor,
  parseLimit,
  type SeqEntry,
} from "../src/pull.ts";

function entry(seq: number, table: SeqEntry["table"] = "sets"): SeqEntry {
  return { seq, table, row: { id: `row-${seq}` } };
}

test("cursor is a non-negative integer, anything else is 0", () => {
  assert.equal(parseCursor(null), 0);
  assert.equal(parseCursor("-4"), 0);
  assert.equal(parseCursor("abc"), 0);
  assert.equal(parseCursor("42"), 42);
});

test("limit defaults to 500 and is capped at 1000", () => {
  assert.equal(parseLimit(null), PULL_DEFAULT_LIMIT);
  assert.equal(parseLimit("0"), 1);
  assert.equal(parseLimit("999999"), PULL_MAX_LIMIT);
  assert.equal(parseLimit("250"), 250);
});

test("page is ordered across tables by sequence", () => {
  const page = buildPullPage(
    [entry(8, "gyms"), entry(3, "sets"), entry(5, "workouts")],
    0,
    2,
  );
  assert.deepEqual(page.changes.map((change) => change.row.id), ["row-3", "row-5"]);
  assert.equal(page.nextCursor, 5);
  // A third entry exists, so another page is required.
  assert.equal(page.hasMore, true);
});

test("nextCursor stays put when nothing new is available", () => {
  const page = buildPullPage([], 17, 500);
  assert.deepEqual(page.changes, []);
  assert.equal(page.nextCursor, 17);
  assert.equal(page.hasMore, false);
});

test("exactly a full page is not 'more'", () => {
  const page = buildPullPage([entry(1), entry(2)], 0, 2);
  assert.equal(page.nextCursor, 2);
  assert.equal(page.hasMore, false);
});

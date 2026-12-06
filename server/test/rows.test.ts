import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError } from "../src/http.ts";
import { parsePushBody, rowValues, serialiseRow } from "../src/rows.ts";

const validChange = {
  table: "sets",
  row: {
    id: "11111111-1111-4111-8111-111111111111",
    updated_at: "2026-12-06T12:00:00.000Z",
    created_at: "2026-12-01T12:00:00.000Z",
    weight: 135,
    reps: 5,
  },
};

function isHttpError(status: number): (error: unknown) => boolean {
  return (error) => error instanceof HttpError && error.status === status;
}

test("accepts a well-formed batch", () => {
  const parsed = parsePushBody({ changes: [validChange] });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.table, "sets");
});

test("rejects an unknown table", () => {
  assert.throws(
    () => parsePushBody({ changes: [{ ...validChange, table: "pr_records" }] }),
    isHttpError(400),
  );
});

test("rejects a missing id and a bad updated_at", () => {
  assert.throws(
    () => parsePushBody({ changes: [{ table: "sets", row: { updated_at: validChange.row.updated_at } }] }),
    isHttpError(400),
  );
  assert.throws(
    () => parsePushBody({ changes: [{ table: "sets", row: { id: "x", updated_at: "not-a-date" } }] }),
    isHttpError(400),
  );
});

test("rejects more than 200 changes with 413", () => {
  const changes = Array.from({ length: 201 }, () => validChange);
  assert.throws(() => parsePushBody({ changes }), isHttpError(413));
});

test("forces the token's user and converts the app's value shapes", () => {
  const { columns, values } = rowValues(
    "sets",
    {
      ...validChange.row,
      user_id: "someone-else",
      deleted: true,
      plate_config: { bar: 45, mode: "per_side", plates: { 45: 2 } },
    },
    "user-1",
    "2026-12-06T13:00:00.000Z",
  );
  const at = (column: string): unknown => values[columns.indexOf(column)];

  assert.equal(at("id"), validChange.row.id);
  assert.equal(at("user_id"), "user-1");
  assert.equal(at("deleted"), 1);
  // JSON must be serialised: a raw array would be sent as a Postgres array.
  assert.equal(
    at("plate_config"),
    JSON.stringify({ bar: 45, mode: "per_side", plates: { 45: 2 } }),
  );
});

test("missing columns are omitted so defaults apply, timestamps fall back", () => {
  const { columns, values } = rowValues(
    "sets",
    { id: "r1", updated_at: "2026-12-06T12:00:00.000Z" },
    "user-1",
    "2026-12-06T13:00:00.000Z",
  );
  assert.ok(!columns.includes("weight"));
  assert.ok(!columns.includes("completed"));
  assert.equal(values[columns.indexOf("created_at")], "2026-12-06T13:00:00.000Z");
});

test("serialiseRow returns ISO timestamps, numbers and no sync_seq", () => {
  const row = serialiseRow("sets", {
    id: "r1",
    user_id: "u1",
    completed_at: new Date("2026-12-06T12:00:00.000Z"),
    deleted: 0,
    plate_config: { bar: 45 },
    sync_seq: "99",
    unknown: "ignored",
  });
  assert.equal(row.completed_at, "2026-12-06T12:00:00.000Z");
  assert.equal(row.deleted, 0);
  assert.equal(row.sync_seq, undefined);
  assert.equal(row.unknown, undefined);
});

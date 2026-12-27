import assert from "node:assert/strict";
import { test } from "node:test";
import { TOOLS, ToolInputError, runTool } from "../src/tools.ts";
import { FakePool, fixtureAthlete, makeRouteHandler } from "./planner-helpers.ts";

const TODAY = new Date().toISOString().slice(0, 10);
const regular = fixtureAthlete("regular", TODAY);
const USER_ID = "user-1";

function toolPool() {
  return new FakePool(makeRouteHandler({ athlete: regular, userId: USER_ID }));
}

async function callTool(
  pool: FakePool,
  name: string,
  args: Record<string, unknown> = {},
  userId = USER_ID,
) {
  return runTool(pool.asPool(), userId, name, args, TODAY);
}

test("tools: the 6 coach tools and 7 planner tools are registered", () => {
  const names = TOOLS.map((tool) => tool.name);
  for (const coachTool of [
    "get_athlete_context",
    "get_recent_workouts",
    "get_exercise_history",
    "get_personal_records",
    "get_body_weights",
    "get_splits",
  ]) {
    assert.ok(names.includes(coachTool), coachTool);
  }
  const plannerTools = [
    "get_exercise_catalog",
    "get_exercise_recency",
    "get_training_balance",
    "get_habits",
    "get_load_suggestions",
    "estimate_duration",
    "get_exercise_history",
  ];
  for (const name of plannerTools) {
    const tool = TOOLS.find((item) => item.name === name);
    assert.ok(tool, `missing tool ${name}`);
    assert.match(tool?.description ?? "", /Numbers returned here are authoritative/);
    assert.ok(
      (tool?.inputSchema.properties as Record<string, unknown>).session_token,
      `${name} needs session_token`,
    );
  }
  // get_exercise_history is one tool that accepts both the coach and planner argument shapes.
  assert.equal(names.filter((name) => name === "get_exercise_history").length, 1);
  // 6 coach tools + 6 new planner tools; get_exercise_history is merged and serves both.
  assert.equal(names.length, 12);
});

test("tools: get_exercise_catalog returns catalog entries in the context shape", async () => {
  const pool = toolPool();
  const result = (await callTool(pool, "get_exercise_catalog")) as {
    focus: string;
    catalog: Array<Record<string, unknown>>;
  };
  assert.equal(result.focus, "auto");
  assert.ok(result.catalog.length >= 5);
  const squat = result.catalog.find((entry) => entry.exerciseId === "ex-squat");
  assert.ok(squat);
  assert.equal(squat.movementPattern, "squat");
  assert.equal(squat.equipment, "barbell");
  assert.equal(squat.isCompound, true);
  assert.equal(typeof squat.daysSinceLast, "number");
  assert.equal(typeof squat.sessionsLast56d, "number");

  await assert.rejects(
    () => callTool(pool, "get_exercise_catalog", { focus: "arms" }),
    ToolInputError,
  );
});

test("tools: get_exercise_recency filters by exercise_ids", async () => {
  const pool = toolPool();
  const all = (await callTool(pool, "get_exercise_recency")) as {
    recency: Array<Record<string, unknown>>;
  };
  assert.ok(all.recency.length >= 5);

  const filtered = (await callTool(pool, "get_exercise_recency", {
    exercise_ids: ["ex-bench"],
  })) as { recency: Array<Record<string, unknown>> };
  assert.equal(filtered.recency.length, 1);
  assert.equal(filtered.recency[0]?.exerciseId, "ex-bench");
  assert.equal(typeof filtered.recency[0]?.daysSinceLast, "number");
  assert.equal(typeof filtered.recency[0]?.sessionsLast56d, "number");
});

test("tools: get_training_balance returns pattern and muscle counts", async () => {
  const pool = toolPool();
  const result = (await callTool(pool, "get_training_balance")) as Record<string, unknown>;
  assert.ok(Array.isArray(result.patterns));
  assert.ok(Array.isArray(result.underTrained));
  assert.ok((result.totalSets120 as number) > 0);
  assert.ok((result.muscles as Record<string, unknown>).chest);
});

test("tools: get_habits returns weekdays, median minutes and pairings", async () => {
  const pool = toolPool();
  const result = (await callTool(pool, "get_habits")) as Record<string, unknown>;
  assert.equal(result.medianSessionMinutes, 60);
  assert.ok((result.medianExercisesPerSession as number) > 0);
  assert.ok(Array.isArray(result.pairings));
  assert.ok((result.pairings as unknown[]).length > 0);
  assert.ok(Array.isArray(result.usualWeekdays));
});

test("tools: get_load_suggestions returns full suggestions and validates inputs", async () => {
  const pool = toolPool();
  const result = (await callTool(pool, "get_load_suggestions", {
    exercise_ids: ["ex-bench", "ex-row", "not-mine"],
    roles: ["primary", "accessory", "accessory"],
  })) as Array<Record<string, unknown>>;
  assert.equal(result.length, 2);
  assert.equal(result[0]?.exerciseId, "ex-bench");
  assert.equal(result[0]?.exerciseName, "Bench Press");
  for (const field of [
    "sets",
    "repMin",
    "repMax",
    "weight",
    "weightUnit",
    "loadSource",
    "loadReason",
    "lastPerformance",
    "e1rmEstimate",
  ]) {
    assert.ok(field in (result[0] ?? {}), `missing ${field}`);
  }
  assert.equal(result[0]?.weightUnit, "lb");

  await assert.rejects(
    () => callTool(pool, "get_load_suggestions", { exercise_ids: [] }),
    ToolInputError,
  );
  await assert.rejects(
    () =>
      callTool(pool, "get_load_suggestions", {
        exercise_ids: Array.from({ length: 13 }, (_, index) => `ex-${index}`),
      }),
    ToolInputError,
  );
  await assert.rejects(
    () =>
      callTool(pool, "get_load_suggestions", {
        exercise_ids: ["ex-bench"],
        roles: ["warmup"],
      }),
    ToolInputError,
  );
});

test("tools: estimate_duration matches the engine formula and reports fits", async () => {
  const pool = toolPool();
  const blocks = [
    { kind: "single", exercises: [{ role: "primary", sets: 4 }] },
    { kind: "single", exercises: [{ role: "accessory", sets: 3 }] },
  ];
  const fits = (await callTool(pool, "estimate_duration", { blocks, minutes: 30 })) as Record<
    string,
    unknown
  >;
  assert.equal(fits.totalMinutes, 24.73);
  assert.equal(fits.fits, true);
  assert.deepEqual(fits.blocks, [9.23, 5]);

  const tooShort = (await callTool(pool, "estimate_duration", { blocks, minutes: 15 })) as Record<
    string,
    unknown
  >;
  assert.equal(tooShort.fits, false);
  assert.equal(tooShort.requestedMinutes, 15);

  await assert.rejects(
    () => callTool(pool, "estimate_duration", { blocks: [], minutes: 30 }),
    ToolInputError,
  );
  await assert.rejects(
    () => callTool(pool, "estimate_duration", { blocks, minutes: 200 }),
    ToolInputError,
  );
  await assert.rejects(
    () =>
      callTool(pool, "estimate_duration", {
        blocks: [{ kind: "single", exercises: [{ role: "primary", sets: 0 }] }],
        minutes: 30,
      }),
    ToolInputError,
  );
});

test("tools: get_exercise_history returns recent sessions and handles unknown ids", async () => {
  const pool = toolPool();
  const result = (await callTool(pool, "get_exercise_history", {
    exercise_id: "ex-bench",
    days: 30,
  })) as {
    found: boolean;
    exerciseName: string;
    sessions: Array<{ date: string; summary: string; sets: unknown[] }>;
  };
  assert.equal(result.found, true);
  assert.equal(result.exerciseName, "Bench Press");
  assert.ok(result.sessions.length > 0);
  for (const session of result.sessions) {
    assert.match(session.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(session.summary, /^\d+x\d+(@| )/);
    assert.ok(session.sets.length > 0);
  }

  const unknown = (await callTool(pool, "get_exercise_history", {
    exercise_id: "not-mine",
  })) as { found: boolean; sessions: unknown[] };
  assert.equal(unknown.found, false);
  assert.deepEqual(unknown.sessions, []);

  await assert.rejects(
    () => callTool(pool, "get_exercise_history", {}),
    ToolInputError,
  );
});

test("tools: every planner tool query is read-only and filtered by the resolved user", async () => {
  const pool = toolPool();
  const userId = "user-a";
  await callTool(pool, "get_exercise_catalog", {}, userId);
  await callTool(pool, "get_exercise_recency", {}, userId);
  await callTool(pool, "get_training_balance", {}, userId);
  await callTool(pool, "get_habits", {}, userId);
  await callTool(pool, "get_load_suggestions", { exercise_ids: ["ex-bench"] }, userId);
  await callTool(pool, "get_exercise_history", { exercise_id: "ex-bench" }, userId);

  assert.ok(pool.queries.length > 0);
  for (const query of pool.queries) {
    const sql = query.sql.replace(/\s+/g, " ").trim();
    assert.match(sql, /^SELECT\b/i, sql);
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i, sql);
    assert.equal(query.params[0], userId, sql);
  }
});

test("tools: estimate_duration performs no database query", async () => {
  const pool = toolPool();
  await callTool(pool, "estimate_duration", {
    blocks: [{ kind: "single", exercises: [{ role: "isolation", sets: 2 }] }],
    minutes: 20,
  });
  assert.equal(pool.queries.length, 0);
});

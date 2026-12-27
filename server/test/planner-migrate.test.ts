import assert from "node:assert/strict";
import { test } from "node:test";
import { migrate } from "../src/migrate.ts";
import { SYNC_TABLES, tableColumns } from "../src/schema.ts";
import { loadConfig } from "../src/env.ts";
import { FakePool } from "./planner-helpers.ts";

test("schema: workouts.plan_id and sets.target_reps_min/max are synced columns", () => {
  const workoutColumns = tableColumns("workouts").map((column) => column.name);
  const setColumns = tableColumns("sets").map((column) => column.name);
  assert.ok(workoutColumns.includes("plan_id"));
  assert.ok(setColumns.includes("target_reps_min"));
  assert.ok(setColumns.includes("target_reps_max"));
  assert.ok(!workoutColumns.includes("sync_seq"));
  assert.ok(!setColumns.includes("sync_seq"));
});

test("schema: workout_plans is never a synced table", () => {
  assert.ok(!(SYNC_TABLES as readonly string[]).includes("workout_plans"));
  assert.equal(SYNC_TABLES.length, 13);
});

test("migrate: creates workout_plans with constraints and index, grants ph_api only", async () => {
  const pool = new FakePool(() => ({ rows: [] }));
  await migrate(pool.asPool());

  const statements = pool.queries.map((query) => query.sql.replace(/\s+/g, " ").trim());
  const joined = statements.join("\n");

  const create = statements.find((sql) =>
    sql.includes("CREATE TABLE IF NOT EXISTS workout_plans"),
  );
  assert.ok(create, "workout_plans table must be created");
  assert.match(create ?? "", /user_id UUID NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(create ?? "", /CHECK \(status IN \('draft','started','completed','discarded'\)\)/);
  assert.match(create ?? "", /source TEXT NOT NULL CHECK \(source IN \('ai','engine'\)\)/);
  assert.match(create ?? "", /workout_id TEXT/);
  assert.match(create ?? "", /ai_raw JSONB/);

  assert.ok(
    statements.some((sql) => sql.includes("CREATE INDEX IF NOT EXISTS workout_plans_user_created_idx")),
    "index must be created",
  );
  assert.ok(
    statements.some((sql) => sql === "GRANT SELECT, INSERT, UPDATE, DELETE ON workout_plans TO ph_api"),
    "ph_api must be granted access",
  );
  assert.ok(
    !joined.includes("workout_plans TO ph_coach_ro"),
    "ph_coach_ro must not access workout_plans",
  );
});

test("migrate: every create/alter statement is idempotent (safe to run twice)", async () => {
  const pool = new FakePool(() => ({ rows: [] }));
  await migrate(pool.asPool());
  await migrate(pool.asPool());

  const statements = pool.queries.map((query) => query.sql.replace(/\s+/g, " ").trim());
  for (const sql of statements) {
    if (/^CREATE TABLE\b/i.test(sql)) {
      assert.match(sql, /^CREATE TABLE IF NOT EXISTS\b/i, sql);
    }
    if (/^CREATE INDEX\b/i.test(sql)) {
      assert.match(sql, /^CREATE INDEX IF NOT EXISTS\b/i, sql);
    }
    if (/^ALTER TABLE\b/i.test(sql)) {
      assert.match(sql, /ADD COLUMN IF NOT EXISTS\b/i, sql);
    }
    assert.doesNotMatch(sql, /\bDROP\b/i, "migrations never drop anything");
  }
});

test("env: planner config defaults and parsing", () => {
  const base = { DATABASE_URL_ADMIN: "postgres://user:pass@localhost:5432/peakhealth" };

  const defaults = loadConfig(base as NodeJS.ProcessEnv);
  assert.equal(defaults.plannerEnabled, false);
  assert.equal(defaults.plannerAiEnabled, false);
  assert.equal(defaults.n8nPlannerWebhookUrl, null);
  assert.equal(defaults.plannerDailyLimit, 5);
  assert.equal(defaults.plannerAiTimeoutMs, 45_000);

  const enabled = loadConfig({
    ...base,
    PLANNER_ENABLED: "true",
    PLANNER_AI_ENABLED: "1",
    N8N_PLANNER_WEBHOOK_URL: "http://n8n:5678/webhook/peakhealth-planner",
    PLANNER_DAILY_LIMIT: "3",
    PLANNER_AI_TIMEOUT_MS: "30000",
  } as NodeJS.ProcessEnv);
  assert.equal(enabled.plannerEnabled, true);
  assert.equal(enabled.plannerAiEnabled, true);
  assert.equal(enabled.n8nPlannerWebhookUrl, "http://n8n:5678/webhook/peakhealth-planner");
  assert.equal(enabled.plannerDailyLimit, 3);
  assert.equal(enabled.plannerAiTimeoutMs, 30_000);

  const other = loadConfig({
    ...base,
    PLANNER_ENABLED: "yes",
    PLANNER_AI_ENABLED: "false",
  } as NodeJS.ProcessEnv);
  assert.equal(other.plannerEnabled, false, "only true / 1 enables a boolean");
  assert.equal(other.plannerAiEnabled, false);

  assert.throws(
    () =>
      loadConfig({ ...base, PLANNER_DAILY_LIMIT: "0" } as NodeJS.ProcessEnv),
    /PLANNER_DAILY_LIMIT/,
  );
});

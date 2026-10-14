import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/dates";
import { listLive } from "@/lib/repo";
import { ensureSeeded } from "@/lib/seed";
import { planImport } from "./logic/plan-import";
import { buildV2Json, serialiseV2Json } from "./logic/v2-json-export";
import { importV2Json } from "./logic/v2-json-import";
import { emptyExisting } from "./logic/types";
import { applyPlan, readExistingRows, readSnapshot, resetDatabase } from "./repo";

const SAMPLE_V1_JSON = join(
  process.cwd(),
  "docs/samples",
  "peakhealth_backup_2026-10-12.json",
);

/**
 * Integration tests for the apply layer (§10, PR-11).
 *
 * These run against `fake-indexeddb`, so the real transaction behaviour is
 * exercised. That matters: D-11 was a missing table in a transaction scope, which
 * no pure test could have caught. Every write path here goes through a
 * transaction that must declare `meta` and `outbox`.
 */

/** One workout with two sets, so the PR rebuild has something to derive from. */
async function addSampleWorkout() {
  const ts = nowIso();

  await db.gyms.put({
    id: "gym-1",
    user_id: "local",
    created_at: ts,
    updated_at: ts,
    deleted_at: null, deleted: 0,
    name: "Home Gym",
  });

  await db.exercises.put({
    id: "ex-1",
    user_id: "local",
    created_at: ts,
    updated_at: ts,
    deleted_at: null, deleted: 0,
    name: "Barbell Back Squat",
    type: "weight",
    equipment_id: null,
    muscle_group_ids: [],
    notes: "",
    plate_calc_enabled: false,
    bar_weight: 45,
    plate_mode: "per_side",
  });

  await db.workouts.put({
    id: "w-1",
    user_id: "local",
    created_at: ts,
    updated_at: ts,
    deleted_at: null, deleted: 0,
    title: "Legs",
    status: "completed",
    started_at: ts,
    ended_at: null,
    paused_at: null,
    paused_total_seconds: 0,
    duration_seconds: 3600,
    gym_id: "gym-1",
    gym_other: null,
    split_day_id: null,
    focus_label: "Legs",
    notes: "",
  });

  await db.workout_exercises.put({
    id: "link-1",
    user_id: "local",
    created_at: ts,
    updated_at: ts,
    deleted_at: null, deleted: 0,
    workout_id: "w-1",
    exercise_id: "ex-1",
    position: 0,
    superset_id: null,
    notes: "",
  });

  const workingType = (await db.set_types.toArray()).find((type) => type.counts_for_prs);
  expect(workingType).toBeDefined();

  for (const [index, weight] of [225, 275].entries()) {
    await db.sets.put({
      id: `set-${index + 1}`,
      user_id: "local",
      created_at: ts,
      updated_at: ts,
      deleted_at: null, deleted: 0,
      workout_exercise_id: "link-1",
      position: index + 1,
      set_type_id: workingType?.id ?? "",
      weight,
      reps: 5,
      duration_seconds: null,
      distance: null,
      speed: null,
      completed: true,
      completed_at: ts,
      plate_config: null,
    });
  }
}

/** A v2 JSON document built from whatever is currently in the database. */
async function exportText(): Promise<string> {
  const snapshot = await readSnapshot();
  return serialiseV2Json(buildV2Json(snapshot, { exportedAt: nowIso(), appVersion: "0.1.0" }));
}

/** Export, wipe, re-import — the whole §10.3 path through real Dexie writes. */
async function roundTrip(): Promise<void> {
  const text = await exportText();
  await resetDatabase();
  await applyPlan(importV2Json(JSON.parse(text), emptyExisting(), "replace"), "replace");
}

describe("data management apply layer (§10)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("round-trips the whole database through export, reset and import", async () => {
    await addSampleWorkout();
    const before = await readSnapshot();

    await roundTrip();

    const after = await readSnapshot();

    expect(after.gyms).toEqual(before.gyms);
    expect(after.exercises).toEqual(before.exercises);
    expect(after.workouts).toEqual(before.workouts);
    expect(after.workoutExercises).toEqual(before.workoutExercises);
    expect(after.sets).toEqual(before.sets);
    expect(after.setTypes).toEqual(before.setTypes);
    expect(after.profile).toEqual(before.profile);
  });

  it("rebuilds PR records after an import (PR-11)", async () => {
    await addSampleWorkout();
    await roundTrip();

    const records = await db.pr_records.toArray();
    expect(records.length).toBeGreaterThan(0);
    expect(records.some((row) => row.weight === 275)).toBe(true);
  });

  it("preserves created_at and updated_at instead of bumping them", async () => {
    await addSampleWorkout();
    const before = await readSnapshot();

    await roundTrip();

    const after = await readSnapshot();
    expect(after.sets[0].created_at).toBe(before.sets[0].created_at);
    expect(after.sets[0].updated_at).toBe(before.sets[0].updated_at);
  });

  it("merge re-importing the same file writes nothing", async () => {
    await addSampleWorkout();
    const text = await exportText();

    const existing = await readExistingRows();
    const result = await applyPlan(importV2Json(JSON.parse(text), existing, "merge"), "merge");

    expect(result.written).toBe(0);

    const after = await readSnapshot();
    expect(after.workouts).toHaveLength(1);
    expect(after.sets).toHaveLength(2);
  });

  it("replace clears rows the file does not contain", async () => {
    await addSampleWorkout();
    const text = await exportText();

    const ts = nowIso();
    await db.workouts.put({
      id: "w-extra",
      user_id: "local",
      created_at: ts,
      updated_at: ts,
      deleted_at: null, deleted: 0,
      title: "Extra",
      status: "completed",
      started_at: ts,
      ended_at: null,
      paused_at: null,
      paused_total_seconds: 0,
      duration_seconds: null,
      gym_id: null,
      gym_other: null,
      split_day_id: null,
      focus_label: "Custom",
      notes: "",
    });

    await applyPlan(importV2Json(JSON.parse(text), emptyExisting(), "replace"), "replace");

    const after = await readSnapshot();
    expect(after.workouts.map((row) => row.id)).toEqual(["w-1"]);
  });

  it("resetDatabase erases data and PR records", async () => {
    await addSampleWorkout();
    await roundTrip();
    expect(await db.pr_records.count()).toBeGreaterThan(0);

    await resetDatabase();

    const after = await readSnapshot();
    expect(after.workouts).toHaveLength(0);
    expect(after.exercises).toHaveLength(0);
    expect(after.sets).toHaveLength(0);
    expect(await db.pr_records.count()).toBe(0);
  });
});

/**
 * The bug this pins: a v1 export carries only four profile settings and **no
 * `id`**, and `applyPlan` used to `put` that object straight into `profiles`.
 * IndexedDB rejects it with
 * `DataError: Evaluating the object store's key path did not yield a value`,
 * which is the error the user hit importing their real 2.5 MB backup.
 */
describe("v1 import through Dexie (regression)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it(
    "applies the real sample file, whose profile is only a partial row",
    async () => {
      const result = planImport(readFileSync(SAMPLE_V1_JSON, "utf8"), emptyExisting(), "replace");
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      // The shape that broke it: settings, but no row identity.
      expect(result.plan.profile).toBeDefined();
      expect((result.plan.profile as { id?: string }).id).toBeUndefined();

      await applyPlan(result.plan, "replace");

      const profile = await db.profiles.toCollection().first();
      expect(profile?.id).toBeTruthy();
      expect(profile?.weight_unit).toBeTruthy();

      // The whole file landed, not just the profile.
      expect((await listLive(db.workouts)).length).toBe(result.plan.workouts.length);
      expect((await listLive(db.sets)).length).toBe(result.plan.sets.length);
      expect((await listLive(db.exercises)).length).toBe(result.plan.exercises.length);
    },
    // The real file is 2.5 MB / ~8,300 sets and this is an integration test, so a
    // generous budget keeps it stable on a slow machine. It runs in ~1 s.
    15_000,
  );

  it("folds a partial profile into the existing row instead of adding a second", async () => {
    const v1 = JSON.stringify({
      settings: { unit: "kg", darkMode: true, theme: "emerald", navigationType: "side" },
      exercises: [],
      history: [],
      weightLogs: [],
    });

    const first = planImport(v1, emptyExisting(), "merge");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await applyPlan(first.plan, "merge");

    // A second import of the same settings must not leave two profile rows.
    const second = planImport(v1, await readExistingRows(), "merge");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    await applyPlan(second.plan, "merge");

    expect(await db.profiles.count()).toBe(1);
    const profile = await db.profiles.toCollection().first();
    expect(profile?.weight_unit).toBe("kg");
    expect(profile?.theme_mode).toBe("dark");
  });
});

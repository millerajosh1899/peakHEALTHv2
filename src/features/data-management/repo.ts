/**
 * Data Management repository (§10). The only place that reads or writes the
 * database on behalf of import/export (AD-4).
 *
 * Rows are written **verbatim**: `created_at`/`updated_at` are preserved rather
 * than bumped, because a backup restore must reproduce the original rows exactly.
 * That is what makes "export → reset → import → identical" a real test.
 */
import { db } from "@/lib/db";
import { nowIso } from "@/lib/dates";
import { enqueueOutbox, getStorageMode } from "@/lib/sync/outbox";
import type { Profile } from "@/lib/db-types";
import { rebuildAllBoards } from "@/features/prs/repo";
import { listLive } from "@/lib/repo";
import { newRow } from "@/lib/row";
import { DEFAULT_PROFILE_FIELDS } from "@/lib/seed";
import type { ExistingRows, ImportPlan, ImportStrategy } from "./logic/types";
import type { Snapshot } from "./logic/v2-json-export";

/** Read every live row, for export. */
export async function readSnapshot(): Promise<Snapshot> {
  const [profile] = await listLive(db.profiles);

  return {
    profile: profile ?? null,
    gyms: await listLive(db.gyms),
    muscleGroups: await listLive(db.muscle_groups),
    equipment: await listLive(db.equipment),
    setTypes: await listLive(db.set_types),
    plates: await listLive(db.plates),
    exercises: await listLive(db.exercises),
    splits: await listLive(db.splits),
    splitDays: await listLive(db.split_days),
    workouts: await listLive(db.workouts),
    workoutExercises: await listLive(db.workout_exercises),
    sets: await listLive(db.sets),
    bodyWeights: await listLive(db.body_weights),
  };
}

/**
 * The rows an import dedupes against (§10.1, §10.3).
 *
 * Workouts and body weights are included because merge mode keys on them, and
 * they are the two tables large enough for a duplicate to matter.
 */
export async function readExistingRows(): Promise<ExistingRows> {
  return {
    gyms: await listLive(db.gyms),
    muscleGroups: await listLive(db.muscle_groups),
    equipment: await listLive(db.equipment),
    setTypes: await listLive(db.set_types),
    plates: await listLive(db.plates),
    exercises: await listLive(db.exercises),
    workouts: await listLive(db.workouts),
    bodyWeights: await listLive(db.body_weights),
  };
}

export interface ApplyResult {
  written: number;
  prRecords: number;
}

/** Every table an import can touch, in dependency order. */
const IMPORT_TABLES = [
  "profiles",
  "gyms",
  "muscle_groups",
  "equipment",
  "set_types",
  "plates",
  "exercises",
  "splits",
  "split_days",
  "workouts",
  "workout_exercises",
  "sets",
  "body_weights",
] as const;

/** Hard-delete every row in the tables an import owns (AD-2 reset). */
async function clearImportTables(): Promise<void> {
  for (const name of IMPORT_TABLES) {
    await db.table(name).clear();
  }
}

/** Which plan rows belong to which table, so the transaction can bulk-write them. */
function planWrites(plan: ImportPlan): Array<[string, unknown[]]> {
  return [
    ["gyms", plan.gyms],
    ["muscle_groups", plan.muscleGroups],
    ["equipment", plan.equipment],
    ["set_types", plan.setTypes],
    ["plates", plan.plates],
    ["exercises", plan.exercises],
    ["splits", plan.splits],
    ["split_days", plan.splitDays],
    ["workouts", plan.workouts],
    ["workout_exercises", plan.workoutExercises],
    ["sets", plan.sets],
    ["body_weights", plan.bodyWeights],
  ];
}

/** True when a plan's profile is a whole row rather than a few settings. */
function isCompleteProfile(profile: Partial<Profile>): profile is Profile {
  return Boolean(profile.id && profile.created_at && profile.updated_at);
}

/**
 * Turn a plan's profile into a row that is safe to `put`.
 *
 * This is the one plan field that can be **partial**: a v1 export carries only
 * four settings (unit, theme, accent, nav orientation) with no id, and putting
 * that directly throws `DataError: Evaluating the object store's key path did not
 * yield a value`.
 *
 * `profiles` holds a single row, so an incoming complete row replaces the stored
 * values but keeps the stored row's identity — otherwise a merge import would
 * leave two profiles behind.
 */
function resolveProfileRow(
  partial: Partial<Profile>,
  existing: Profile | undefined,
): Profile {
  if (isCompleteProfile(partial) && !existing) return partial;

  const base = existing ?? { ...newRow(), ...DEFAULT_PROFILE_FIELDS };

  return {
    ...base,
    ...partial,
    id: base.id,
    user_id: base.user_id,
    created_at: base.created_at,
    updated_at: nowIso(),
  };
}

/**
 * Apply a plan.
 *
 * - `replace` clears the user's data first, so the file becomes the database.
 *   This is a restore, not a merge.
 * - `merge` writes only the rows the mapper already decided are new, which makes
 *   re-importing the same file a no-op.
 *
 * `meta` is declared in the transaction because `enqueueOutbox` reads the storage
 * mode from it — the same trap that broke every write in D-11.
 */
export async function applyPlan(
  plan: ImportPlan,
  strategy: ImportStrategy,
): Promise<ApplyResult> {
  const storageMode = await getStorageMode();

  let written = 0;

  await db.transaction(
    "rw",
    [...IMPORT_TABLES.map((name) => db.table(name)), db.meta, db.outbox],
    async () => {
      const existingProfile = (await db.profiles.toCollection().first()) as Profile | undefined;

      if (strategy === "replace") {
        await clearImportTables();
      }

      // `replace` has just emptied the table, so the plan's profile stands alone
      // (and a complete one is restored verbatim). `merge` folds it into the row
      // already there, because `profiles` only ever holds one.
      if (plan.profile) {
        await db.profiles.put(
          resolveProfileRow(plan.profile, strategy === "replace" ? undefined : existingProfile),
        );
      }

      for (const [name, rows] of planWrites(plan)) {
        if (rows.length === 0) continue;
        await db.table(name).bulkPut(rows);
        written += rows.length;

        // Queue for push only in cloud mode; local-only has nothing to converge
        // with, and an 8,000-row outbox would be pure overhead (§7.9).
        if (storageMode === "server") {
          for (const row of rows as Array<{ id: string }>) {
            await enqueueOutbox(name, row.id, "put", row);
          }
        }
      }

      // An unfinished workout in the file becomes the live one (§10.1).
      if (plan.activeWorkoutId && strategy === "replace") {
        await db.workouts.update(plan.activeWorkoutId, { status: "active" });
      }
    },
  );

  // PR-11: records are derived, so they are rebuilt rather than imported.
  const prRecords = await rebuildAllBoards();

  return { written, prRecords };
}

/**
 * Erase every user-data row but keep `meta` (Phase 4's "also erase workout
 * data" on sign-out).
 *
 * Unlike {@link resetDatabase}, the user's preferences (theme, nav
 * orientation, weight unit) and the seeded flag survive, so the device comes
 * back up in local mode as the app it was, minus the library.
 */
export async function clearUserData(): Promise<void> {
  await db.transaction(
    "rw",
    [...IMPORT_TABLES.map((name) => db.table(name)), db.pr_records, db.outbox],
    async () => {
      await clearImportTables();
      await db.pr_records.clear();
      await db.outbox.clear();
    },
  );
}

/** Erase all user data, leaving the app installed. Used by "Delete all data". */
export async function resetDatabase(): Promise<void> {
  await db.transaction(
    "rw",
    [...IMPORT_TABLES.map((name) => db.table(name)), db.pr_records, db.outbox, db.meta],
    async () => {
      await clearImportTables();
      await db.pr_records.clear();
      await db.outbox.clear();
    },
  );
}

/** Timestamp used in export filenames and the export document itself. */
export { nowIso };

/**
 * First-run seed data (§5) and the reset used by Settings -> Danger zone.
 *
 * Idempotent: `ensureSeeded` runs once, guarded by a `meta` flag, and is safe
 * to call on every app boot.
 */
import type {
  BaseRow,
  Equipment,
  Gym,
  MetaEntry,
  MuscleGroup,
  Plate,
  PrRecord,
  Profile,
  SetType,
  Split,
  SplitDay,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "./db-types";
import { db } from "./db";
import { LOCAL_USER_ID } from "./ids";
import { newRow } from "./row";

const SEEDED_KEY = "seeded";
const SCHEMA_VERSION_KEY = "schemaVersion";

/** Current local schema version, surfaced in Settings -> Data Management. */
export const LOCAL_SCHEMA_VERSION = "2";

/** AD-11: seeded set types and whether they can produce a PR. */
export const SEED_SET_TYPES: ReadonlyArray<{
  name: string;
  counts_for_prs: boolean;
}> = [
  { name: "Warm-up", counts_for_prs: false },
  { name: "Working Set", counts_for_prs: true },
  { name: "Drop Set", counts_for_prs: true },
  { name: "Cool-down", counts_for_prs: false },
];

/**
 * Default profile values, used by the seed **and** by the import apply layer.
 *
 * Exported because a v1 import carries only four profile fields (unit, theme,
 * accent, nav orientation) and needs the rest from somewhere. Sharing this object
 * means a fresh install and a v1 import cannot disagree about the defaults.
 */
export const DEFAULT_PROFILE_FIELDS: Omit<Profile, keyof BaseRow> = {
  username: "",
  avatar_url: null,
  dob: null,
  gender: "prefer_not",
  weight_unit: "lbs",
  theme_mode: "system",
  accent: "indigo",
  nav_orientation: "bottom",
  last_gym_id: null,
};

export const SEED_MUSCLE_GROUPS: readonly string[] = [
  "Back",
  "Biceps",
  "Calves",
  "Chest",
  "Core",
  "Forearms",
  "Glutes",
  "Hamstrings",
  "Quads",
  "Shoulders",
  "Triceps",
];

/** Plate weights in lbs, stored heaviest first for the calculator UI. */
export const SEED_PLATES_LBS: readonly number[] = [45, 35, 25, 10, 5, 2.5];

export const SEED_EQUIPMENT: readonly string[] = [
  "Barbell",
  "Bodyweight",
  "Cable",
  "Dumbbell",
  "EZ-Bar",
  "Kettlebell",
  "Machine",
  "Smith Machine",
];

export const SEED_GYM_NAME = "Home Gym";

function build<T extends BaseRow>(extra: Omit<T, keyof BaseRow>): T {
  return { ...newRow(LOCAL_USER_ID), ...extra } as T;
}

/** Has the database been seeded already? */
export async function isSeeded(): Promise<boolean> {
  const entry = await db.meta.get(SEEDED_KEY);
  return entry?.value === "1";
}

/**
 * Seed the database on first run. Safe to call repeatedly.
 * Returns true when seeding actually happened.
 */
export async function ensureSeeded(): Promise<boolean> {
  if (await isSeeded()) return false;

  await db.transaction(
    "rw",
    [
      db.profiles,
      db.gyms,
      db.equipment,
      db.muscle_groups,
      db.set_types,
      db.plates,
      db.meta,
    ],
    async () => {
      const now = new Date().toISOString();
      const meta: MetaEntry[] = [
        { key: SEEDED_KEY, value: "1" },
        { key: SCHEMA_VERSION_KEY, value: LOCAL_SCHEMA_VERSION },
      ];
      await db.meta.bulkPut(meta);

      await db.profiles.put(build<Profile>(DEFAULT_PROFILE_FIELDS));

      await db.gyms.put(build<Gym>({ name: SEED_GYM_NAME }));

      await db.equipment.bulkPut(
        SEED_EQUIPMENT.map((name) => build<Equipment>({ name, gym_ids: [] })),
      );

      await db.muscle_groups.bulkPut(
        SEED_MUSCLE_GROUPS.map((name) => build<MuscleGroup>({ name })),
      );

      await db.set_types.bulkPut(
        SEED_SET_TYPES.map((type, index) =>
          build<SetType>({
            name: type.name,
            counts_for_prs: type.counts_for_prs,
            sort_order: index,
          }),
        ),
      );

      await db.plates.bulkPut(
        SEED_PLATES_LBS.map((weight) => build<Plate>({ weight, unit: "lbs" })),
      );

      void now;
    },
  );

  return true;
}

/**
 * Reset local data to the seeded state (§7.9 Danger zone).
 * Hard-deletes every row, including derived and sync bookkeeping tables.
 */
export async function resetLocalData(): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.profiles,
      db.gyms,
      db.equipment,
      db.muscle_groups,
      db.set_types,
      db.plates,
      db.exercises,
      db.splits,
      db.split_days,
      db.workouts,
      db.workout_exercises,
      db.sets,
      db.body_weights,
      db.pr_records,
      db.outbox,
      db.meta,
    ],
    async () => {
      await Promise.all([
        db.profiles.clear(),
        db.gyms.clear(),
        db.equipment.clear(),
        db.muscle_groups.clear(),
        db.set_types.clear(),
        db.plates.clear(),
        db.exercises.clear(),
        db.splits.clear(),
        db.split_days.clear(),
        db.workouts.clear(),
        db.workout_exercises.clear(),
        db.sets.clear(),
        db.body_weights.clear(),
        db.pr_records.clear(),
        db.outbox.clear(),
        db.meta.clear(),
      ]);
    },
  );
  await ensureSeeded();
}

/** Unused-tables guard so the schema list above stays honest at compile time. */
export type SeededTables = {
  splits: Split;
  split_days: SplitDay;
  workouts: Workout;
  workout_exercises: WorkoutExercise;
  sets: WorkoutSet;
  pr_records: PrRecord;
};

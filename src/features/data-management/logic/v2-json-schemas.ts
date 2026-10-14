/**
 * Zod schemas for the v2 JSON export (§10.3).
 *
 * Every row is validated on the way in, so a corrupted backup cannot write
 * half-shaped rows into Dexie. `deleted_at` is part of the base row because the
 * export is a verbatim snapshot.
 */
import { z } from "zod";

/** Identity and soft-delete bookkeeping, present on every row. */
export const baseRowSchema = {
  id: z.string().min(1),
  user_id: z.string(),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
  // D-18: indexable mirror of `deleted_at`. Defaulted so a file exported before
  // the flag existed still parses, and every exported row is live anyway.
  deleted: z.union([z.literal(0), z.literal(1)]).default(0),
};

export const gymSchema = z.object({
  ...baseRowSchema,
  name: z.string(),
  gym_ids: z.array(z.string()).optional(),
});

export const muscleGroupSchema = z.object({
  ...baseRowSchema,
  name: z.string(),
});

export const equipmentSchema = z.object({
  ...baseRowSchema,
  name: z.string(),
  gym_ids: z.array(z.string()),
});

export const setTypeSchema = z.object({
  ...baseRowSchema,
  name: z.string(),
  counts_for_prs: z.boolean(),
  sort_order: z.number(),
});

export const plateSchema = z.object({
  ...baseRowSchema,
  weight: z.number(),
  unit: z.enum(["lbs", "kg"]),
});

export const exerciseSchema = z.object({
  ...baseRowSchema,
  name: z.string(),
  type: z.enum(["weight", "cardio"]),
  equipment_id: z.string().nullable(),
  muscle_group_ids: z.array(z.string()),
  notes: z.string(),
  plate_calc_enabled: z.boolean(),
  bar_weight: z.number(),
  plate_mode: z.enum(["per_side", "total"]),
});

export const splitSchema = z.object({
  ...baseRowSchema,
  name: z.string(),
  is_active: z.boolean(),
});

export const splitDaySchema = z.object({
  ...baseRowSchema,
  split_id: z.string(),
  name: z.string(),
  position: z.number(),
  muscle_group_ids: z.array(z.string()),
});

export const workoutSchema = z.object({
  ...baseRowSchema,
  title: z.string(),
  status: z.enum(["active", "paused", "completed"]),
  started_at: z.string().min(1),
  ended_at: z.string().nullable(),
  paused_at: z.string().nullable(),
  paused_total_seconds: z.number(),
  duration_seconds: z.number().nullable(),
  gym_id: z.string().nullable(),
  gym_other: z.string().nullable(),
  split_day_id: z.string().nullable(),
  focus_label: z.string(),
  notes: z.string(),
});

export const workoutExerciseSchema = z.object({
  ...baseRowSchema,
  workout_id: z.string(),
  exercise_id: z.string(),
  position: z.number(),
  superset_id: z.string().nullable().default(null),
  notes: z.string(),
});

/** AD-11: the plate breakdown stored on a set. */
export const plateConfigSchema = z.object({
  bar: z.number(),
  mode: z.enum(["per_side", "total"]),
  plates: z.record(z.string(), z.number()),
});

export const setSchema = z.object({
  ...baseRowSchema,
  workout_exercise_id: z.string(),
  position: z.number(),
  set_type_id: z.string(),
  weight: z.number(),
  reps: z.number(),
  duration_seconds: z.number().nullable(),
  distance: z.number().nullable(),
  speed: z.number().nullable(),
  completed: z.boolean(),
  completed_at: z.string().nullable(),
  plate_config: plateConfigSchema.nullable(),
});

export const bodyWeightSchema = z.object({
  ...baseRowSchema,
  measured_at: z.string().min(1),
  weight: z.number(),
});

export const profileSchema = z.object({
  ...baseRowSchema,
  username: z.string(),
  avatar_url: z.string().nullable(),
  dob: z.string().nullable(),
  gender: z.enum(["male", "female", "other", "prefer_not"]),
  weight_unit: z.enum(["lbs", "kg"]),
  theme_mode: z.enum(["light", "dark", "system"]),
  accent: z.enum(["indigo", "violet", "emerald", "teal", "amber", "orange", "rose", "sky"]),
  nav_orientation: z.enum(["side", "bottom"]),
  last_gym_id: z.string().nullable(),
});

/** The whole file. Table arrays default to `[]` so a partial export still loads. */
export const v2FileSchema = z.object({
  app: z.literal("peakhealth"),
  schemaVersion: z.literal(2),
  exportedAt: z.string().optional(),
  appVersion: z.string().optional(),
  profile: profileSchema.nullable().optional(),
  gyms: z.array(z.unknown()).default([]),
  muscleGroups: z.array(z.unknown()).default([]),
  equipment: z.array(z.unknown()).default([]),
  setTypes: z.array(z.unknown()).default([]),
  plates: z.array(z.unknown()).default([]),
  exercises: z.array(z.unknown()).default([]),
  splits: z.array(z.unknown()).default([]),
  splitDays: z.array(z.unknown()).default([]),
  workouts: z.array(z.unknown()).default([]),
  workoutExercises: z.array(z.unknown()).default([]),
  sets: z.array(z.unknown()).default([]),
  bodyWeights: z.array(z.unknown()).default([]),
});

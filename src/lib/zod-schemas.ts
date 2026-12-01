/**
 * Zod schemas (§4, §12.7).
 *
 * Used by every form and by the import pipeline. §12.7 caps notes at 5,000
 * characters and names at 100; those limits are enforced here as well as by the
 * server's own columns, so invalid data cannot be created by either path.
 */
import { z } from "zod";

export const NAME_MAX = 100;
export const NOTES_MAX = 5000;

export const weightUnitSchema = z.enum(["lbs", "kg"]);
export const themeModeSchema = z.enum(["light", "dark", "system"]);
export const navOrientationSchema = z.enum(["side", "bottom"]);
export const accentSchema = z.enum([
  "indigo",
  "violet",
  "emerald",
  "teal",
  "amber",
  "orange",
  "rose",
  "sky",
]);
export const genderSchema = z.enum(["male", "female", "other", "prefer_not"]);
export const exerciseTypeSchema = z.enum(["weight", "cardio"]);
export const plateModeSchema = z.enum(["per_side", "total"]);
export const workoutStatusSchema = z.enum(["active", "paused", "completed"]);

/** A trimmed, non-empty, length-capped name. */
export const nameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(NAME_MAX, `Name must be ${NAME_MAX} characters or fewer`);

/** Notes may be empty but never unbounded. */
export const notesSchema = z.string().max(NOTES_MAX).default("");

/** Weights are stored in lbs and can never be negative. */
export const weightSchema = z.number().min(0).max(100000);
export const repsSchema = z.number().int().min(0).max(10000);

/** `{ bar, mode, plates: { "45": 2 } }` (brief §5). */
export const plateConfigSchema = z.object({
  bar: z.number().min(0),
  mode: plateModeSchema,
  plates: z.record(z.string(), z.number().int().min(0)),
});

/** Every synced row carries this envelope (§5). */
export const baseRowSchema = z.object({
  id: z.uuid(),
  user_id: z.string().min(1),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  deleted_at: z.iso.datetime().nullable(),
});

export const exerciseFormSchema = z.object({
  name: nameSchema,
  type: exerciseTypeSchema,
  equipment_id: z.uuid().nullable(),
  muscle_group_ids: z.array(z.uuid()).default([]),
  notes: notesSchema,
  plate_calc_enabled: z.boolean().default(false),
  bar_weight: weightSchema.default(0),
  plate_mode: plateModeSchema.default("per_side"),
});

export const splitDayFormSchema = z.object({
  name: nameSchema,
  muscle_group_ids: z.array(z.uuid()).default([]),
});

export const splitFormSchema = z.object({
  name: nameSchema,
  days: z.array(splitDayFormSchema).min(1, "A split needs at least one day"),
});

export const equipmentFormSchema = z.object({
  name: nameSchema,
  /** Empty means "available at all gyms", which is the default (§5). */
  gym_ids: z.array(z.uuid()).default([]),
});

export const profileFormSchema = z.object({
  username: z.string().trim().max(NAME_MAX).default(""),
  avatar_url: z.string().max(2_000_000).nullable().default(null),
  dob: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
    .nullable()
    .default(null),
  gender: genderSchema.default("prefer_not"),
});

export const gymFormSchema = z.object({ name: nameSchema });
export const muscleGroupFormSchema = z.object({ name: nameSchema });
export const plateFormSchema = z.object({
  weight: z.number().positive(),
  unit: weightUnitSchema,
});
export const setTypeFormSchema = z.object({
  name: nameSchema,
  counts_for_prs: z.boolean().default(true),
});

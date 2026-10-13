/**
 * Public types for the profile feature.
 *
 * Entity row types are owned by `src/lib/db-types.ts` (the schema module) and
 * re-exported here so cross-feature imports stay behind this feature's
 * `index.ts` (AD-10).
 */
export type {
  AccentName,
  Gender,
  NavOrientation,
  Profile,
  ThemeMode,
  WeightUnit,
} from "@/lib/db-types";

/** The eight accent presets from §11, in display order. */
export const ACCENT_PRESETS = [
  "indigo",
  "violet",
  "emerald",
  "teal",
  "amber",
  "orange",
  "rose",
  "sky",
] as const;

export const WEIGHT_UNITS = ["lbs", "kg"] as const;
export const THEME_MODES = ["light", "dark", "system"] as const;
export const NAV_ORIENTATIONS = ["side", "bottom"] as const;
export const GENDERS = ["male", "female", "other", "prefer_not"] as const;

/** Human labels for the gender select (§7.9 User Profile). */
export const GENDER_LABELS: Record<(typeof GENDERS)[number], string> = {
  male: "Male",
  female: "Female",
  other: "Other",
  prefer_not: "Prefer not to say",
};

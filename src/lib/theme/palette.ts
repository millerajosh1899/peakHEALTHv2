/**
 * §11 fixed semantic palettes: muscle groups and weight plates (§2, Layer 3).
 * These do NOT follow the accent, because here the colour is the information.
 *
 * v5: muscle groups are one tonal ramp from light to dark instead of eight
 * hues, so a distribution bar stays quiet and the accent has room to mark the
 * leading group. Plates keep real IWF bumper colours, because a lifter reads a
 * plate by its colour.
 */

const MUSCLE_STEPS = [
  "#a9afb5",
  "#939aa1",
  "#7d848c",
  "#686f77",
  "#545b63",
  "#41474e",
];

/** Groups that always read the same step, so Chest is never twice a colour. */
const MUSCLE_BUCKETS: Record<string, number> = {
  chest: 0,
  pecs: 0,
  back: 1,
  lats: 1,
  traps: 1,
  legs: 2,
  quads: 2,
  quadriceps: 2,
  hamstrings: 2,
  glutes: 2,
  calves: 3,
  shoulders: 3,
  delts: 3,
  arms: 4,
  biceps: 4,
  triceps: 4,
  forearms: 5,
  core: 4,
  abs: 4,
  cardio: 3,
  "full body": 5,
};

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic muscle-group colour (hashes the name for custom groups). */
export function muscleColor(name: string): string {
  const key = name.trim().toLowerCase();
  const step = MUSCLE_BUCKETS[key];
  if (step !== undefined) return MUSCLE_STEPS[step];
  return MUSCLE_STEPS[fnv1a(key) % MUSCLE_STEPS.length];
}

/** The tonal ramp itself, for a legend or a series that needs every step. */
export const MUSCLE_RAMP = MUSCLE_STEPS;

const PLATE_BUCKETS: Record<string, string> = {
  "45": "#a8432f",
  "35": "#2f5f96",
  "25": "#2f7d4f",
  "10": "#b8862b",
  "5": "#cbc4b8",
  "2.5": "#9aa1a8",
  "20": "#2f5f96",
  "15": "#b8862b",
  "1.25": "#9aa1a8",
};

/** Plate colour by weight; a custom plate falls back to the chrome step. */
export function plateColor(weight: number): string {
  return PLATE_BUCKETS[String(weight)] ?? "#6f767d";
}

/** Fixed semantic colours, for JS-driven visuals (charts, badges). */
export const SEMANTIC = {
  success: "#4cc38a",
  danger: "#e5484d",
  warning: "#d99a4a",
} as const;

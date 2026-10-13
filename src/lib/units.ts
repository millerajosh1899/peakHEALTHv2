/**
 * AD-7 — Canonical units.
 *
 * Every weight in the database is stored in **lbs** as a `numeric`. Conversion
 * happens for display only, based on the user's `weight_unit` setting. kg is
 * displayed to 0.1 precision.
 *
 * Plates carry their own `unit` column, so plate math reads the plate's unit
 * rather than the profile's. See `src/features/plates`.
 */

export type WeightUnit = "lbs" | "kg";

/** Exact international avoirdupois pound definition (1 lb = 0.45359237 kg). */
export const KG_PER_LB = 0.45359237;

export const DEFAULT_WEIGHT_UNIT: WeightUnit = "lbs";

/** Decimal places used when rendering a value in the given unit. */
export const DISPLAY_DECIMALS: Record<WeightUnit, number> = {
  lbs: 1,
  kg: 1,
};

export function lbsToKg(lbs: number): number {
  return lbs * KG_PER_LB;
}

export function kgToLbs(kg: number): number {
  return kg / KG_PER_LB;
}

/** Convert a stored lbs value into the given display unit (unrounded). */
export function toDisplayWeight(lbs: number, unit: WeightUnit): number {
  return unit === "kg" ? lbsToKg(lbs) : lbs;
}

/** Convert a user-entered display value back into the canonical lbs value. */
export function fromDisplayWeight(value: number, unit: WeightUnit): number {
  return unit === "kg" ? kgToLbs(value) : value;
}

/** Round a display-unit value to the precision the unit is shown at. */
export function roundForDisplay(value: number, unit: WeightUnit): number {
  const factor = 10 ** DISPLAY_DECIMALS[unit];
  return Math.round(value * factor) / factor;
}

/**
 * Format a value that is already expressed in `unit`.
 *
 * lbs trims a trailing `.0` so a 225 lb squat reads "225" rather than "225.0",
 * which is what a lifter expects. kg always keeps one decimal, per AD-7.
 */
export function formatWeightValue(value: number, unit: WeightUnit): string {
  const fixed = value.toFixed(DISPLAY_DECIMALS[unit]);
  if (unit === "lbs" && fixed.endsWith(".0")) {
    return fixed.slice(0, -2);
  }
  return fixed;
}

/** Convert a stored lbs value to the display unit and format it. */
export function formatWeight(lbs: number, unit: WeightUnit): string {
  return formatWeightValue(toDisplayWeight(lbs, unit), unit);
}

/** Format a stored lbs value with its unit suffix, e.g. "225 lbs". */
export function formatWeightWithUnit(lbs: number, unit: WeightUnit): string {
  return `${formatWeight(lbs, unit)} ${unit}`;
}

/**
 * Round a user-entered display value to the nearest step and return it in lbs.
 * Used by the ± steppers on the set row.
 */
export function stepWeightInLbs(
  currentLbs: number,
  stepInDisplayUnits: number,
  direction: 1 | -1,
  unit: WeightUnit,
): number {
  const display = toDisplayWeight(currentLbs, unit);
  const next = roundForDisplay(display + stepInDisplayUnits * direction, unit);
  return Math.max(0, fromDisplayWeight(next, unit));
}

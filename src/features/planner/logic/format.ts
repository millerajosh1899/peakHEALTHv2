/**
 * Planner P4.3: the display strings of a plan. Pure: no React, no database.
 *
 * Every number comes from the API; these functions only format it. The one
 * exception is `planWeightToLbs`, which converts the API's unit to the app's
 * canonical stored unit (lbs) and invents nothing.
 */
import type {
  Plan,
  PlanExercise,
  PlanLoadSource,
  PlanStatus,
} from "@/lib/sync/apiTypes";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight, formatWeightWithUnit, kgToLbs } from "@/lib/units";

/** "44 of 45 min". */
export function minutesLine(estimated: number, requested: number): string {
  return `${estimated} of ${requested} min`;
}

/** The source badge: an AI plan is still the coach's. */
export function sourceLabel(source: "ai" | "engine"): string {
  return source === "ai" ? "Coach plan" : "Standard plan";
}

/** "3 × 8–10", or "3 × 8" when the range is one number. */
export function repRangeLabel(sets: number, repMin: number, repMax: number): string {
  const range = repMin === repMax ? String(repMin) : `${repMin}–${repMax}`;
  return `${sets} × ${range}`;
}

/** The chip beside a weight (brief §3 `loadSource`). */
export function loadSourceLabel(source: PlanLoadSource): string {
  switch (source) {
    case "progression":
    case "repeat":
      return "From history";
    case "deload_after_gap":
      return "Eased back";
    case "athlete_choice":
      return "Your choice";
    case "bodyweight":
      return "Bodyweight";
    default:
      return "Your choice";
  }
}

/**
 * A plan weight in the app's canonical stored unit (lbs).
 *
 * The database stores lbs (AD-7); the contract may send `kg`.
 */
export function planWeightToLbs(
  weight: number | null,
  unit: "lb" | "kg",
): number | null {
  if (weight === null || !Number.isFinite(weight)) return null;
  const lbs = unit === "kg" ? kgToLbs(weight) : weight;
  return Math.round(lbs * 100) / 100;
}

/**
 * Put every plan weight in the app's stored unit (lbs) and say so.
 *
 * The preview edits, the steppers and the workout creator then all work in one
 * unit, so a `kg` plan and a `lb` plan cannot drift apart.
 */
export function normalisePlanUnits(plan: Plan): Plan {
  return {
    ...plan,
    blocks: plan.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.map((exercise) => ({
        ...exercise,
        weight: planWeightToLbs(exercise.weight, exercise.weightUnit),
        weightUnit: "lb" as const,
      })),
    })),
  };
}

/** One display step, converted to stored lbs (5 lbs, or 2.5 kg in lbs). */
export function displayStepToLbs(profileUnit: WeightUnit, step: number): number {
  const lbs = profileUnit === "kg" ? kgToLbs(step) : step;
  return Math.round(lbs * 100) / 100;
}

/** The weight cell: bodyweight, no number yet, or the load in the athlete's unit. */
export function weightLabel(
  exercise: Pick<PlanExercise, "weight" | "weightUnit" | "loadSource">,
  profileUnit: WeightUnit,
): string {
  if (exercise.loadSource === "bodyweight" || (exercise.weight !== null && exercise.weight === 0)) {
    return "Bodyweight";
  }
  if (exercise.weight === null) return "Pick weight";
  const lbs = planWeightToLbs(exercise.weight, exercise.weightUnit);
  return lbs === null ? "Pick weight" : formatWeightWithUnit(lbs, profileUnit);
}

/** "estimated 267 lbs", or null when the server sent no estimate. */
export function e1rmLabel(value: number | null, profileUnit: WeightUnit): string | null {
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  return `estimated ${formatWeight(value, profileUnit)} ${profileUnit}`;
}

/** The step a weight stepper takes, in the athlete's display unit. */
export function weightStep(profileUnit: WeightUnit): number {
  return profileUnit === "kg" ? 2.5 : 5;
}

/** A one-line status for a recent plan. */
export function statusLabel(status: PlanStatus): string {
  switch (status) {
    case "started":
      return "Started";
    case "completed":
      return "Done";
    case "discarded":
      return "Discarded";
    default:
      return "Draft";
  }
}

/** "12 of 15 sets done", or null when the server sent no adherence numbers. */
export function adherenceLabel(
  completed: number | null | undefined,
  planned: number | null | undefined,
): string | null {
  if (typeof completed !== "number" || typeof planned !== "number" || planned <= 0) {
    return null;
  }
  return `${completed} of ${planned} sets done`;
}

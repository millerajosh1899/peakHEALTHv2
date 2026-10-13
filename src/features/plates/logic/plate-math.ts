/**
 * Plate math (§7.3, AD-11). Pure: no React, no database.
 *
 * AD-11: "each exercise has `plate_mode = 'per_side' | 'total'`
 * (default `per_side`). Total = `bar + Σ(count × plate) × (per_side ? 2 : 1)`."
 *
 * Plate counts are stored **per side**. Plate weights are unit-agnostic here —
 * the caller passes values in the same unit (plates carry their own unit, AD-7).
 */
import type { PlateMode } from "@/lib/db-types";

export interface PlateConfigLike {
  bar: number;
  mode: PlateMode;
  /** plate weight (as a string key) -> count on ONE side */
  plates: Record<string, number>;
}

/** Round away binary floating-point noise (0.1 + 0.2) at display precision. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Total load on the bar, including the bar itself. */
export function computePlateTotal(config: PlateConfigLike): number {
  const perSide = Object.entries(config.plates).reduce(
    (sum, [weight, count]) => sum + Number(weight) * count,
    0,
  );
  const multiplier = config.mode === "per_side" ? 2 : 1;
  return round(config.bar + perSide * multiplier);
}

/** Total weight loaded from plates only, excluding the bar. */
export function computePlateWeight(config: PlateConfigLike): number {
  return round(computePlateTotal(config) - config.bar);
}

/** How many plates are on one side. */
export function countPlatesPerSide(config: PlateConfigLike): number {
  return Object.values(config.plates).reduce((sum, count) => sum + count, 0);
}

/**
 * §7.3: "the step is the smallest plate × 2 when per side".
 *
 * With no plates configured there is no meaningful step, so callers get 0 and
 * should fall back to a sensible default.
 */
export function smallestPlateStep(plateWeights: number[], mode: PlateMode): number {
  if (plateWeights.length === 0) return 0;
  const smallest = Math.min(...plateWeights);
  return round(mode === "per_side" ? smallest * 2 : smallest);
}

export interface PlateSolution {
  plates: Record<string, number>;
  /** True when the target is reachable exactly with the available plates. */
  exact: boolean;
  /** Amount still missing (0 when exact). */
  remainder: number;
}

/**
 * Work out plate counts for a target total, using the heaviest plates first.
 *
 * This is a convenience for the calculator's "solve" affordance — the primary
 * interaction is the user tapping +/− per plate, so a greedy result is fine as
 * long as we report whether it was exact. Standard plate sets (45/35/25/10/5/2.5)
 * are solved exactly by this approach.
 */
export function solvePlates(
  targetTotal: number,
  bar: number,
  plateWeights: number[],
  mode: PlateMode,
): PlateSolution {
  const multiplier = mode === "per_side" ? 2 : 1;
  const perSideTarget = (targetTotal - bar) / multiplier;

  if (!Number.isFinite(perSideTarget) || perSideTarget <= 0) {
    return { plates: {}, exact: perSideTarget === 0, remainder: Math.max(0, -perSideTarget) };
  }

  const descending = [...new Set(plateWeights.filter((weight) => weight > 0))].sort(
    (a, b) => b - a,
  );

  const plates: Record<string, number> = {};
  let remaining = round(perSideTarget);

  for (const weight of descending) {
    if (remaining < weight) continue;
    const count = Math.floor(round(remaining / weight));
    if (count <= 0) continue;
    plates[String(weight)] = count;
    remaining = round(remaining - weight * count);
  }

  return { plates, exact: remaining === 0, remainder: round(Math.max(0, remaining)) };
}

/** A fresh, empty configuration for a given bar. */
export function emptyPlateConfig(bar: number, mode: PlateMode): PlateConfigLike {
  return { bar, mode, plates: {} };
}

/** Immutably adjust one plate's count on one side. */
export function withPlateCount(
  config: PlateConfigLike,
  plateWeight: number,
  count: number,
): PlateConfigLike {
  const plates = { ...config.plates };
  const key = String(plateWeight);
  if (count <= 0) {
    delete plates[key];
  } else {
    plates[key] = count;
  }
  return { ...config, plates };
}

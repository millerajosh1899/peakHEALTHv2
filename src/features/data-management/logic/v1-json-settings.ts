/**
 * v1 JSON → new tables, settings half (§10.1). **Pure**.
 *
 * The legacy shape:
 * `{ exercises[], history[], weightLogs[], activeWorkout|null, settings{} }`
 */
import type { AccentName, NavOrientation, Profile, Split, SplitDay, ThemeMode, WeightUnit } from "@/lib/db-types";
import { newRow } from "@/lib/row";
import { ensureGym, ensureMuscleGroup, ensurePlate, type ImportCollector } from "./collector";
import type { ExistingRows } from "./types";

export interface V1Settings {
  unit?: string;
  darkMode?: boolean;
  theme?: string;
  navigationType?: string;
  fontSize?: string | number;
  gyms?: Array<{ id: string; name: string }>;
  muscleGroups?: string[];
  equipmentTypes?: Array<{ name: string; usePlateCalculator?: boolean; barWeight?: number }>;
  plateWeights?: number[];
  workoutSplit?: Array<{ name: string; muscleGroups?: string[] }>;
}

const ACCENTS: AccentName[] = [
  "indigo",
  "violet",
  "emerald",
  "teal",
  "amber",
  "orange",
  "rose",
  "sky",
];

/**
 * Legacy theme names mapped onto our eight presets.
 *
 * §10.1: "map by name; if it's not a preset → `indigo`". The alias table exists
 * because legacy themes were named after colours we no longer use, and silently
 * dropping a user's choice to indigo when "blue" obviously means indigo would be
 * unhelpful.
 */
const ACCENT_ALIASES: Record<string, AccentName> = {
  blue: "indigo",
  indigo: "indigo",
  purple: "violet",
  violet: "violet",
  green: "emerald",
  emerald: "emerald",
  teal: "teal",
  cyan: "sky",
  lightblue: "sky",
  sky: "sky",
  yellow: "amber",
  amber: "amber",
  gold: "amber",
  orange: "orange",
  red: "rose",
  pink: "rose",
  rose: "rose",
};

export function mapAccent(theme: string | undefined): AccentName {
  if (!theme) return "indigo";
  const normalized = theme.toLowerCase().replace(/[\s_-]/g, "");
  if ((ACCENTS as string[]).includes(normalized)) return normalized as AccentName;
  return ACCENT_ALIASES[normalized] ?? "indigo";
}

/** §10.1: `"Bottom Bar"` → `bottom`, anything else → `side`. */
export function mapNavOrientation(value: string | undefined): NavOrientation {
  return value === "Bottom Bar" ? "bottom" : "side";
}

export function mapWeightUnit(unit: string | undefined): WeightUnit {
  return unit?.toLowerCase() === "kg" ? "kg" : "lbs";
}

export function mapThemeMode(darkMode: boolean | undefined): ThemeMode {
  return darkMode ? "dark" : "light";
}

export interface MappedSettings {
  profile: Partial<Profile>;
  split: Split | null;
  splitDays: SplitDay[];
}

/**
 * Map the legacy `settings` object.
 *
 * Equipment plate settings are intentionally **not** applied here: §10.1 moves
 * them to the exercise level, which the exercise mapper handles.
 */
export function mapV1Settings(
  collector: ImportCollector,
  existing: ExistingRows,
  settings: V1Settings,
): MappedSettings {
  // Gyms keep their legacy ids so history rows can reference them directly.
  const gyms = settings.gyms ?? [];
  for (const legacyGym of gyms) {
    const gym = ensureGym(collector, existing, legacyGym.name);
    collector.gymIdMap.set(legacyGym.id, gym.id);
  }

  for (const name of settings.muscleGroups ?? []) {
    ensureMuscleGroup(collector, existing, name);
  }

  for (const equipment of settings.equipmentTypes ?? []) {
    // Availability defaults to all gyms; the plate settings move to exercises.
    const item = { ...newRow(), name: equipment.name.trim(), gym_ids: [] };
    if (!collector.equipment.some((row) => row.name.toLowerCase() === item.name.toLowerCase())) {
      collector.equipment.push(item);
    }
  }

  const unit = mapWeightUnit(settings.unit);
  for (const weight of settings.plateWeights ?? []) {
    if (Number.isFinite(weight) && weight > 0) {
      ensurePlate(collector, existing, weight, unit);
    }
  }

  // §10.1: the legacy split becomes one active split with days in array order.
  let split: Split | null = null;
  const splitDays: SplitDay[] = [];
  const legacyDays = settings.workoutSplit ?? [];

  if (legacyDays.length > 0) {
    split = { ...newRow(), name: "Imported Split", is_active: true } as Split;
    collector.splits.push(split);

    legacyDays.forEach((day, index) => {
      const muscleIds = (day.muscleGroups ?? []).map(
        (name) => ensureMuscleGroup(collector, existing, name).id,
      );
      const splitDay = {
        ...newRow(),
        split_id: split!.id,
        name: day.name.trim() || `Day ${index + 1}`,
        position: index,
        muscle_group_ids: muscleIds,
      } as SplitDay;
      splitDays.push(splitDay);
      collector.splitDays.push(splitDay);
    });
  }

  if (settings.fontSize !== undefined) {
    collector.report.dropped.push(
      `settings.fontSize (${String(settings.fontSize)}) — the design system fixes type scale`,
    );
  }

  return {
    profile: {
      weight_unit: unit,
      theme_mode: mapThemeMode(settings.darkMode),
      accent: mapAccent(settings.theme),
      nav_orientation: mapNavOrientation(settings.navigationType),
    },
    split,
    splitDays,
  };
}

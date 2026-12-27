import type { Equipment, MovementPattern } from "./vocab.ts";
import type { ExerciseTags } from "./types.ts";

/**
 * The default tag map (decision C): tags come from the exercise's current name
 * at plan time. Nothing is stored on the exercise row.
 *
 * Normalise the name first, then look it up. If the full name has no match,
 * remove noise words (`barbell`, `dumbbell`, `db`, `bb`) and look up again.
 */

export function normalizeExerciseName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NOISE_TOKENS = new Set(["barbell", "dumbbell", "db", "bb"]);

function stripNoise(normalized: string): string {
  return normalized
    .split(" ")
    .filter((token) => token && !NOISE_TOKENS.has(token))
    .join(" ")
    .trim();
}

interface TagSeed {
  pattern: MovementPattern;
  muscles: string[];
  equipment: Equipment;
  compound: boolean;
  unilateral: boolean;
}

function seed(
  pattern: MovementPattern,
  muscles: string[],
  equipment: Equipment,
  compound: boolean,
  unilateral = false,
): TagSeed {
  return { pattern, muscles, equipment, compound, unilateral };
}

/** Keys are already normalised names. */
const DEFAULT_TAGS: Readonly<Record<string, TagSeed>> = {
  // Squat
  "back squat": seed("squat", ["quads", "glutes"], "barbell", true),
  squat: seed("squat", ["quads", "glutes"], "barbell", true),
  "front squat": seed("squat", ["quads", "glutes"], "barbell", true),
  "goblet squat": seed("squat", ["quads", "glutes"], "kettlebell", true),
  "leg press": seed("squat", ["quads", "glutes"], "machine", true),
  // Hinge
  deadlift: seed("hinge", ["hamstrings", "glutes", "back"], "barbell", true),
  "romanian deadlift": seed("hinge", ["hamstrings", "glutes"], "barbell", true),
  "hip thrust": seed("hinge", ["glutes", "hamstrings"], "barbell", true),
  // Lunge
  lunge: seed("lunge", ["quads", "glutes"], "dumbbell", true, true),
  "walking lunge": seed("lunge", ["quads", "glutes"], "dumbbell", true, true),
  "split squat": seed("lunge", ["quads", "glutes"], "bodyweight", true, true),
  // Push
  "bench press": seed("horizontal_push", ["chest", "triceps", "shoulders"], "barbell", true),
  "barbell bench press": seed("horizontal_push", ["chest", "triceps", "shoulders"], "barbell", true),
  "incline bench press": seed("horizontal_push", ["chest", "triceps", "shoulders"], "barbell", true),
  "incline dumbbell bench press": seed(
    "horizontal_push",
    ["chest", "triceps", "shoulders"],
    "dumbbell",
    true,
  ),
  "dumbbell bench press": seed("horizontal_push", ["chest", "triceps", "shoulders"], "dumbbell", true),
  "overhead press": seed("vertical_push", ["shoulders", "triceps"], "barbell", true),
  "dumbbell shoulder press": seed("vertical_push", ["shoulders", "triceps"], "dumbbell", true),
  "seated dumbbell shoulder press": seed(
    "vertical_push",
    ["shoulders", "triceps"],
    "dumbbell",
    true,
  ),
  "push up": seed("horizontal_push", ["chest", "triceps", "shoulders"], "bodyweight", true),
  pushups: seed("horizontal_push", ["chest", "triceps", "shoulders"], "bodyweight", true),
  "push ups": seed("horizontal_push", ["chest", "triceps", "shoulders"], "bodyweight", true),
  dip: seed("vertical_push", ["triceps", "chest", "shoulders"], "bodyweight", true),
  // Pull
  "barbell row": seed("horizontal_pull", ["back", "lats", "biceps"], "barbell", true),
  "bent over row": seed("horizontal_pull", ["back", "lats", "biceps"], "barbell", true),
  "bent over barbell row": seed("horizontal_pull", ["back", "lats", "biceps"], "barbell", true),
  "dumbbell row": seed("horizontal_pull", ["back", "lats", "biceps"], "dumbbell", true, true),
  "cable row": seed("horizontal_pull", ["back", "lats", "biceps"], "cable", true),
  "seated cable row": seed("horizontal_pull", ["back", "lats", "biceps"], "cable", true),
  "pull up": seed("vertical_pull", ["lats", "back", "biceps"], "bodyweight", true),
  pullups: seed("vertical_pull", ["lats", "back", "biceps"], "bodyweight", true),
  "pull ups": seed("vertical_pull", ["lats", "back", "biceps"], "bodyweight", true),
  "chin up": seed("vertical_pull", ["lats", "biceps", "back"], "bodyweight", true),
  chinup: seed("vertical_pull", ["lats", "biceps", "back"], "bodyweight", true),
  "lat pulldown": seed("vertical_pull", ["lats", "back", "biceps"], "cable", true),
  "face pull": seed("isolation_upper", ["shoulders", "back"], "cable", false),
  // Upper isolation
  "biceps curl": seed("isolation_upper", ["biceps"], "dumbbell", false),
  "hammer curl": seed("isolation_upper", ["biceps", "forearms"], "dumbbell", false),
  "triceps pushdown": seed("isolation_upper", ["triceps"], "cable", false),
  "skull crusher": seed("isolation_upper", ["triceps"], "barbell", false),
  "lateral raise": seed("isolation_upper", ["shoulders"], "dumbbell", false),
  // Lower isolation
  "leg curl": seed("isolation_lower", ["hamstrings"], "machine", false),
  "leg extension": seed("isolation_lower", ["quads"], "machine", false),
  "calf raise": seed("isolation_lower", ["calves"], "machine", false),
  // Core and carry
  plank: seed("core", ["core"], "bodyweight", false),
  "hanging leg raise": seed("core", ["core"], "bodyweight", false),
  "farmer carry": seed("carry", ["forearms", "core", "back"], "dumbbell", true),
};

/** Match the full normalised name first, then the name without noise words. */
function findSeed(rawName: string): TagSeed | null {
  const normalized = normalizeExerciseName(rawName);
  if (!normalized) return null;
  const direct = DEFAULT_TAGS[normalized];
  if (direct) return direct;
  const stripped = stripNoise(normalized);
  if (stripped && stripped !== normalized) {
    return DEFAULT_TAGS[stripped] ?? null;
  }
  return null;
}

/** Resolve a user equipment row name to the planner equipment value. */
export function equipmentFromName(name: string | null | undefined): Equipment | null {
  if (!name) return null;
  const normalized = normalizeExerciseName(name);
  if (!normalized) return null;
  if (normalized.includes("barbell") || normalized === "bb" || normalized.includes("olympic")) {
    return "barbell";
  }
  if (normalized.includes("dumbbell") || normalized === "db") return "dumbbell";
  if (normalized.includes("kettlebell")) return "kettlebell";
  if (normalized.includes("cable") || normalized.includes("pulley")) return "cable";
  if (
    normalized.includes("machine") ||
    normalized.includes("smith") ||
    normalized.includes("sled") ||
    normalized.includes("press machine")
  ) {
    return "machine";
  }
  if (normalized.includes("band")) return "band";
  if (
    normalized.includes("bodyweight") ||
    normalized.includes("body weight") ||
    normalized === "none" ||
    normalized === "body"
  ) {
    return "bodyweight";
  }
  return "other";
}

/**
 * Resolve the tags for one exercise.
 *
 * Equipment comes from the exercise's own equipment row name when possible,
 * then from the map, then `other`. Unknown exercises get `other` and
 * `tagSource: "unknown"`.
 */
export function resolveTags(
  name: string,
  equipmentName?: string | null,
): ExerciseTags {
  const rowEquipment = equipmentFromName(equipmentName);
  const found = findSeed(name);
  if (!found) {
    return {
      movementPattern: "other",
      primaryMuscles: [],
      equipment: rowEquipment ?? "other",
      isCompound: false,
      isUnilateral: false,
      tagSource: "unknown",
    };
  }
  return {
    movementPattern: found.pattern,
    primaryMuscles: [...found.muscles],
    equipment: rowEquipment ?? found.equipment,
    isCompound: found.compound,
    isUnilateral: found.unilateral,
    tagSource: "default",
  };
}

/** Number of seeded exercises plus aliases (tests assert coverage). */
export function defaultTagCount(): number {
  return Object.keys(DEFAULT_TAGS).length;
}

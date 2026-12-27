/**
 * Fixed planner vocabulary: movement patterns, equipment, muscles, focuses.
 *
 * The focus map is the single place that decides which movement patterns a
 * requested focus includes. The engine, the validator and the MCP tools all use
 * it, so a plan can never disagree with the request.
 */

export type MovementPattern =
  | "squat"
  | "hinge"
  | "lunge"
  | "horizontal_push"
  | "vertical_push"
  | "horizontal_pull"
  | "vertical_pull"
  | "carry"
  | "core"
  | "isolation_upper"
  | "isolation_lower"
  | "conditioning"
  | "other";

export type Equipment =
  | "barbell"
  | "dumbbell"
  | "kettlebell"
  | "machine"
  | "cable"
  | "bodyweight"
  | "band"
  | "other";

export type PlanFocus = "auto" | "upper" | "lower" | "push" | "pull" | "legs" | "full_body";
export type PlanEnergy = "low" | "normal" | "high";
export type PlanRole = "primary" | "accessory" | "isolation";
export type LoadSource =
  | "progression"
  | "repeat"
  | "deload_after_gap"
  | "athlete_choice"
  | "bodyweight";

export const PLAN_FOCUSES: readonly PlanFocus[] = [
  "auto",
  "upper",
  "lower",
  "push",
  "pull",
  "legs",
  "full_body",
];

export const PLAN_ENERGIES: readonly PlanEnergy[] = ["low", "normal", "high"];
export const PLAN_ROLES: readonly PlanRole[] = ["primary", "accessory", "isolation"];

export const MOVEMENT_PATTERNS: readonly MovementPattern[] = [
  "squat",
  "hinge",
  "lunge",
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
  "carry",
  "core",
  "isolation_upper",
  "isolation_lower",
  "conditioning",
  "other",
];

/** The lower-case muscle vocabulary used in `primaryMuscles`. */
export const MUSCLES = [
  "quads",
  "glutes",
  "hamstrings",
  "calves",
  "chest",
  "back",
  "lats",
  "shoulders",
  "biceps",
  "triceps",
  "core",
  "forearms",
] as const;

export type Muscle = (typeof MUSCLES)[number];

const PUSH_PATTERNS: readonly MovementPattern[] = [
  "horizontal_push",
  "vertical_push",
  "isolation_upper",
];
const PULL_PATTERNS: readonly MovementPattern[] = [
  "horizontal_pull",
  "vertical_pull",
  "isolation_upper",
];
const LEG_PATTERNS: readonly MovementPattern[] = ["squat", "hinge", "lunge", "isolation_lower"];
const UPPER_PATTERNS: readonly MovementPattern[] = [...PUSH_PATTERNS, ...PULL_PATTERNS];
const LOWER_PATTERNS: readonly MovementPattern[] = [...LEG_PATTERNS, "core", "carry"];

/** Which patterns a focus includes. `auto` means "no filter". */
export const FOCUS_PATTERNS: Record<PlanFocus, readonly MovementPattern[]> = {
  auto: MOVEMENT_PATTERNS,
  full_body: MOVEMENT_PATTERNS,
  upper: UPPER_PATTERNS,
  lower: LOWER_PATTERNS,
  push: PUSH_PATTERNS,
  pull: PULL_PATTERNS,
  legs: LEG_PATTERNS,
};

/** The 8 bare pattern words the app sends inside `request.avoid`. */
export const AVOID_PATTERN_WORDS: Readonly<Record<string, readonly MovementPattern[]>> = {
  push: ["horizontal_push", "vertical_push"],
  pull: ["horizontal_pull", "vertical_pull"],
  squat: ["squat"],
  hinge: ["hinge"],
  lunge: ["lunge"],
  carry: ["carry"],
  core: ["core"],
  cardio: ["conditioning"],
};

const PUSH_ISOLATION_MUSCLES = ["chest", "triceps", "shoulders"];
const PULL_ISOLATION_MUSCLES = ["biceps", "back", "lats", "forearms"];

export interface FocusTagLike {
  readonly movementPattern: MovementPattern;
  readonly primaryMuscles: readonly string[];
}

/** Does this exercise belong to the requested focus? `auto` accepts all. */
export function focusMatchesExercise(focus: PlanFocus, tag: FocusTagLike): boolean {
  if (focus === "auto") return true;
  if (!FOCUS_PATTERNS[focus].includes(tag.movementPattern)) return false;
  if (tag.movementPattern !== "isolation_upper") return true;
  const muscles = focus === "push" ? PUSH_ISOLATION_MUSCLES : focus === "pull" ? PULL_ISOLATION_MUSCLES : null;
  if (!muscles) return true;
  return tag.primaryMuscles.some((muscle) => muscles.includes(muscle));
}

/** Is this exercise excluded by the app's `avoid` list (ids and pattern words)? */
export function avoidMatchesExercise(
  avoid: readonly string[],
  exerciseId: string,
  tag: FocusTagLike,
): boolean {
  for (const raw of avoid) {
    const value = raw.trim().toLowerCase();
    if (!value) continue;
    if (value === exerciseId.toLowerCase()) return true;
    const patterns = AVOID_PATTERN_WORDS[value];
    if (patterns && patterns.includes(tag.movementPattern)) return true;
  }
  return false;
}

/** Map an under-trained pattern to the focus that would train it. */
export function patternToFocus(pattern: MovementPattern): PlanFocus {
  switch (pattern) {
    case "horizontal_push":
    case "vertical_push":
      return "push";
    case "horizontal_pull":
    case "vertical_pull":
      return "pull";
    case "squat":
    case "hinge":
    case "lunge":
    case "isolation_lower":
      return "legs";
    case "isolation_upper":
      return "upper";
    case "core":
    case "carry":
      return "lower";
    default:
      return "full_body";
  }
}

export function focusLabel(focus: PlanFocus): string {
  const labels: Record<PlanFocus, string> = {
    auto: "Full body",
    upper: "Upper body",
    lower: "Lower body",
    push: "Push day",
    pull: "Pull day",
    legs: "Leg day",
    full_body: "Full body",
  };
  return labels[focus];
}

export function patternLabel(pattern: MovementPattern): string {
  const labels: Record<MovementPattern, string> = {
    squat: "squat",
    hinge: "hinge",
    lunge: "lunge",
    horizontal_push: "horizontal push",
    vertical_push: "vertical push",
    horizontal_pull: "horizontal pull",
    vertical_pull: "vertical pull",
    carry: "carry",
    core: "core",
    isolation_upper: "upper-body isolation",
    isolation_lower: "lower-body isolation",
    conditioning: "conditioning",
    other: "other",
  };
  return labels[pattern];
}

export function roleLabel(role: PlanRole): string {
  const labels: Record<PlanRole, string> = {
    primary: "primary",
    accessory: "accessory",
    isolation: "isolation",
  };
  return labels[role];
}

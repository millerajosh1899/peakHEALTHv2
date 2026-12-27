import { PLANNER_CONFIG } from "../config.ts";
import { clamp, roundTo, weekdayOf } from "../dates.ts";
import type {
  CatalogExercise,
  ExerciseTags,
  Plan,
  PlanBlock,
  PlanExercise,
  PlanRequest,
  PlanningContext,
} from "../types.ts";
import {
  FOCUS_PATTERNS,
  avoidMatchesExercise,
  focusLabel,
  focusMatchesExercise,
  patternLabel,
  patternToFocus,
  type MovementPattern,
  type PlanFocus,
  type PlanRole,
} from "../vocab.ts";
import { estimateDuration } from "./duration.ts";
import { suggestLoad } from "./loads.ts";

export interface PlanIdentity {
  id: string;
  createdAt: string;
}

type WhyKind = "primary" | "neglected" | "under_trained" | "accessory" | "unknown";

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function tagsFromCatalog(catalog: readonly CatalogExercise[]): Record<string, ExerciseTags> {
  const tags: Record<string, ExerciseTags> = {};
  for (const entry of catalog) {
    tags[entry.exerciseId] = {
      movementPattern: entry.movementPattern,
      primaryMuscles: [...entry.primaryMuscles],
      equipment: entry.equipment,
      isCompound: entry.isCompound,
      isUnilateral: entry.isUnilateral,
      tagSource: entry.tagSource,
    };
  }
  return tags;
}

function makeSingle(exercise: PlanExercise): PlanBlock {
  return { kind: "single", restSeconds: 0, estimatedMinutes: 0, exercises: [exercise] };
}

function countExercises(blocks: readonly PlanBlock[]): number {
  return blocks.reduce((sum, block) => sum + block.exercises.length, 0);
}

function weekdayPatternSets(
  context: PlanningContext,
  tags: Readonly<Record<string, ExerciseTags>>,
): Map<MovementPattern, number> {
  const result = new Map<MovementPattern, number>();
  const targetWeekday = weekdayOf(context.athlete.today);
  for (const session of context.history ?? []) {
    if (weekdayOf(session.date) !== targetWeekday) continue;
    for (const exercise of session.exercises) {
      const tag = tags[exercise.exerciseId];
      if (!tag || tag.movementPattern === "other") continue;
      const working = exercise.sets.filter((set) => set.completed === true && set.reps > 0).length;
      if (working === 0) continue;
      result.set(tag.movementPattern, (result.get(tag.movementPattern) ?? 0) + working);
    }
  }
  return result;
}

const FOCUS_ORDER: readonly PlanFocus[] = ["push", "pull", "legs", "upper", "lower", "full_body"];

/** Choose a focus for `request.focus === "auto"` from balance, then habits. */
function chooseFocus(
  request: PlanRequest,
  context: PlanningContext,
  tags: Readonly<Record<string, ExerciseTags>>,
): PlanFocus {
  if (request.focus !== "auto") return request.focus;
  const candidates = new Map<PlanFocus, { deficit: number; weekdaySets: number }>();
  for (const pattern of context.balance.underTrained) {
    const row = context.balance.patterns.find((item) => item.pattern === pattern);
    if (!row) continue;
    const focus = patternToFocus(pattern);
    const current = candidates.get(focus) ?? { deficit: 0, weekdaySets: 0 };
    current.deficit += row.share120 - row.share28;
    candidates.set(focus, current);
  }
  if (candidates.size === 0) return "full_body";

  const weekdaySets = weekdayPatternSets(context, tags);
  for (const focus of candidates.keys()) {
    const sets = FOCUS_PATTERNS[focus].reduce(
      (sum, pattern) => sum + (weekdaySets.get(pattern) ?? 0),
      0,
    );
    const current = candidates.get(focus);
    if (current) current.weekdaySets = sets;
  }

  let bestFocus: PlanFocus = "full_body";
  let best = { deficit: -Infinity, weekdaySets: -Infinity, order: 99 };
  for (const focus of FOCUS_ORDER) {
    const candidate = candidates.get(focus);
    if (!candidate) continue;
    const score = { deficit: candidate.deficit, weekdaySets: candidate.weekdaySets, order: FOCUS_ORDER.indexOf(focus) };
    if (
      score.deficit > best.deficit + 1e-12 ||
      (Math.abs(score.deficit - best.deficit) <= 1e-12 &&
        (score.weekdaySets > best.weekdaySets ||
          (score.weekdaySets === best.weekdaySets && score.order < best.order)))
    ) {
      best = score;
      bestFocus = focus;
    }
  }
  return bestFocus;
}

function whyText(
  kind: WhyKind,
  role: PlanRole,
  entry: CatalogExercise,
  context: PlanningContext,
): string {
  const days = entry.daysSinceLast;
  let text: string;
  switch (kind) {
    case "primary":
      text = `Your main ${patternLabel(entry.movementPattern)} lift — compound, last done ${days ?? 0} day(s) ago.`;
      break;
    case "neglected":
      text = `Not trained in ${days ?? 0} days — a good time to bring it back.`;
      break;
    case "under_trained":
      text = `${patternLabel(entry.movementPattern)} is below your usual volume — this fills the gap.`;
      break;
    case "unknown":
      text = "You have trained this before; kept as a familiar extra.";
      break;
    default:
      text =
        role === "isolation"
          ? `Focused ${patternLabel(entry.movementPattern)} work to round out the session.`
          : `Adds ${patternLabel(entry.movementPattern)} work to balance the session.`;
  }
  return truncate(text, 160);
}

function createExercise(
  entry: CatalogExercise,
  role: PlanRole,
  request: PlanRequest,
  context: PlanningContext,
  tags: Readonly<Record<string, ExerciseTags>>,
  whyKind: WhyKind,
): PlanExercise {
  const suggestion = suggestLoad(
    entry.exerciseId,
    context.history ?? [],
    tags,
    role,
    context.athlete.weightUnit,
    context.athlete.today,
    entry.name,
  );
  const adjust = PLANNER_CONFIG.energyAdjust[request.energy];
  const bounds = PLANNER_CONFIG.setBounds[role];
  const sets = clamp(PLANNER_CONFIG.defaultSets[role] + adjust, bounds[0], bounds[1]);

  return {
    exerciseId: entry.exerciseId,
    exerciseName: entry.name,
    role,
    sets,
    repMin: suggestion.repMin,
    repMax: suggestion.repMax,
    weight: suggestion.weight,
    weightUnit: suggestion.weightUnit,
    loadSource: suggestion.loadSource,
    loadReason: suggestion.loadReason,
    why: whyText(whyKind, role, entry, context),
    lastPerformance: suggestion.lastPerformance,
    e1rmEstimate: suggestion.e1rmEstimate,
  };
}

const OPPOSITE_PATTERNS: Partial<Record<MovementPattern, MovementPattern>> = {
  horizontal_push: "horizontal_pull",
  horizontal_pull: "horizontal_push",
  vertical_push: "vertical_pull",
  vertical_pull: "vertical_push",
  squat: "hinge",
  hinge: "squat",
};

function copyBlocks(blocks: readonly PlanBlock[]): PlanBlock[] {
  return blocks.map((block) => ({
    ...block,
    exercises: block.exercises.map((exercise) => ({ ...exercise })),
  }));
}

/** Pair opposing single accessory/isolation blocks into supersets. */
function pairOpposing(blocks: readonly PlanBlock[], tags: Readonly<Record<string, ExerciseTags>>): PlanBlock[] {
  const result = copyBlocks(blocks);
  for (let index = 0; index < result.length; index += 1) {
    const block = result[index];
    if (!block || block.kind !== "single" || block.exercises.length !== 1) continue;
    const first = block.exercises[0];
    if (!first || first.role === "primary") continue;
    const pattern = tags[first.exerciseId]?.movementPattern;
    if (!pattern) continue;
    const opposite = OPPOSITE_PATTERNS[pattern];
    if (!opposite) continue;

    for (let partnerIndex = index + 1; partnerIndex < result.length; partnerIndex += 1) {
      const partnerBlock = result[partnerIndex];
      if (!partnerBlock || partnerBlock.kind !== "single" || partnerBlock.exercises.length !== 1) continue;
      const partner = partnerBlock.exercises[0];
      if (!partner || partner.role === "primary") continue;
      const partnerPattern = tags[partner.exerciseId]?.movementPattern;
      if (partnerPattern !== opposite) continue;
      result[index] = {
        kind: "superset",
        restSeconds: 0,
        estimatedMinutes: 0,
        exercises: [first, partner],
      };
      result.splice(partnerIndex, 1);
      break;
    }
  }
  return result;
}

function dropLastExercise(blocks: PlanBlock[]): PlanBlock[] {
  const result = copyBlocks(blocks);
  while (result.length > 0) {
    const block = result[result.length - 1];
    if (!block) break;
    if (block.exercises.length > 0) {
      block.exercises.pop();
      if (block.exercises.length === 0) result.pop();
      else if (block.exercises.length === 1) block.kind = "single";
      break;
    }
    result.pop();
  }
  return result;
}

/** Reduce the last reducible set by one, never below the role's minimum. */
function reduceOneSet(blocks: PlanBlock[]): boolean {
  for (let blockIndex = blocks.length - 1; blockIndex >= 0; blockIndex -= 1) {
    const block = blocks[blockIndex];
    if (!block) continue;
    for (let exerciseIndex = block.exercises.length - 1; exerciseIndex >= 0; exerciseIndex -= 1) {
      const exercise = block.exercises[exerciseIndex];
      if (!exercise) continue;
      const minimum = PLANNER_CONFIG.setBounds[exercise.role][0];
      if (exercise.sets > minimum) {
        exercise.sets -= 1;
        return true;
      }
    }
  }
  return false;
}

const EPSILON = 1e-9;

function fitBlocksToBudget(
  input: readonly PlanBlock[],
  budgetMinutes: number,
  tags: Readonly<Record<string, ExerciseTags>>,
): PlanBlock[] {
  let current = copyBlocks(input);
  const minutes = (blocks: readonly PlanBlock[]) => estimateDuration(blocks).totalMinutes;
  const over = () => minutes(current) > budgetMinutes + EPSILON;
  if (!over()) return current;

  const paired = pairOpposing(current, tags);
  if (minutes(paired) < minutes(current)) current = paired;
  if (!over()) return current;

  while (over() && countExercises(current) > 2) {
    current = dropLastExercise(current);
  }

  let guard = 0;
  while (over() && guard < 200) {
    if (!reduceOneSet(current)) break;
    guard += 1;
  }
  if (!over()) return current;

  // Two exercises remain and the math is still tight: make them one superset.
  const flat = current.flatMap((block) => block.exercises);
  if (flat.length === 2) {
    let candidate: PlanBlock[] = [
      { kind: "superset", restSeconds: 0, estimatedMinutes: 0, exercises: flat },
    ];
    guard = 0;
    while (minutes(candidate) > budgetMinutes + EPSILON && guard < 200) {
      if (!reduceOneSet(candidate)) break;
      guard += 1;
    }
    return candidate;
  }
  return current;
}

export function buildEnginePlan(
  request: PlanRequest,
  context: PlanningContext,
  identity?: PlanIdentity,
): Plan {
  const tags = tagsFromCatalog(context.catalog);
  const focus = request.focus === "auto" ? chooseFocus(request, context, tags) : request.focus;
  const avoided = (entry: CatalogExercise) => avoidMatchesExercise(request.avoid, entry.exerciseId, entry);
  const budget = request.minutes * PLANNER_CONFIG.timeTolerance;
  const blocks: PlanBlock[] = [];
  const selected = new Set<string>();

  // 1. Primaries: compound, tagged, in focus, with history.
  const primaryCount = request.minutes >= 50 ? 2 : 1;
  const inFocus = context.catalog.filter(
    (entry) =>
      !avoided(entry) &&
      entry.tagSource !== "unknown" &&
      entry.isCompound &&
      entry.daysSinceLast !== null &&
      focusMatchesExercise(focus, entry),
  );
  const primaryPool =
    inFocus.length > 0
      ? inFocus
      : context.catalog.filter(
          (entry) =>
            !avoided(entry) &&
            entry.tagSource !== "unknown" &&
            entry.isCompound &&
            entry.daysSinceLast !== null,
        );
  const within21 = primaryPool.filter((entry) => (entry.daysSinceLast ?? 999) <= 21);
  const sortedPrimaries = [...(within21.length > 0 ? within21 : primaryPool)].sort(
    (a, b) =>
      (b.daysSinceLast ?? -1) - (a.daysSinceLast ?? -1) ||
      a.exerciseId.localeCompare(b.exerciseId),
  );
  for (const entry of sortedPrimaries.slice(0, primaryCount)) {
    blocks.push(
      makeSingle(createExercise(entry, "primary", request, context, tags, "primary")),
    );
    selected.add(entry.exerciseId);
  }

  // 2. Neglected slot: last done 21-120 days ago, matching focus, if it fits.
  const window = PLANNER_CONFIG.neglectedWindowDays;
  const neglectedPool = context.catalog
    .filter(
      (entry) =>
        !avoided(entry) &&
        !selected.has(entry.exerciseId) &&
        entry.daysSinceLast !== null &&
        entry.daysSinceLast >= window[0] &&
        entry.daysSinceLast <= window[1] &&
        (focus === "auto" || focus === "full_body"
          ? entry.movementPattern !== "other"
          : focusMatchesExercise(focus, entry)),
    )
    .sort(
      (a, b) =>
        (b.daysSinceLast ?? -1) - (a.daysSinceLast ?? -1) ||
        a.exerciseId.localeCompare(b.exerciseId),
    );
  for (const entry of neglectedPool) {
    const role: PlanRole = entry.isCompound ? "accessory" : "isolation";
    const exercise = createExercise(
      entry,
      role,
      request,
      context,
      tags,
      entry.tagSource === "unknown" ? "unknown" : "neglected",
    );
    const projected = [...blocks, makeSingle(exercise)];
    if (
      blocks.length === 0 ||
      estimateDuration(projected).totalMinutes <= budget + EPSILON
    ) {
      blocks.push(makeSingle(exercise));
      selected.add(entry.exerciseId);
      break;
    }
  }

  // 3. Accessories: fill the remaining time, under-trained patterns first.
  const underIndex = new Map<MovementPattern, number>();
  context.balance.underTrained.forEach((pattern, index) => underIndex.set(pattern, index));

  const accessoryPool = context.catalog
    .filter((entry) => {
      if (avoided(entry) || selected.has(entry.exerciseId)) return false;
      if (entry.tagSource === "unknown" && entry.daysSinceLast === null) return false;
      if (focus === "auto" || focus === "full_body") {
        return entry.movementPattern !== "other" || entry.daysSinceLast !== null;
      }
      return focusMatchesExercise(focus, entry);
    })
    .sort((a, b) => {
      const underA = underIndex.get(a.movementPattern) ?? 99;
      const underB = underIndex.get(b.movementPattern) ?? 99;
      if (underA !== underB) return underA - underB;
      const daysA = a.daysSinceLast ?? -1;
      const daysB = b.daysSinceLast ?? -1;
      if (daysA !== daysB) return daysB - daysA;
      if (a.isCompound !== b.isCompound) return a.isCompound ? -1 : 1;
      return a.exerciseId.localeCompare(b.exerciseId);
    });

  for (const entry of accessoryPool) {
    if (blocks.length >= PLANNER_CONFIG.maxExercises) break;
    const role: PlanRole = entry.isCompound ? "accessory" : "isolation";
    const whyKind: WhyKind =
      entry.tagSource === "unknown"
        ? "unknown"
        : underIndex.has(entry.movementPattern)
          ? "under_trained"
          : "accessory";
    const exercise = createExercise(entry, role, request, context, tags, whyKind);
    const projected = [...blocks, makeSingle(exercise)];
    const totalExercises = countExercises(blocks);
    if (
      totalExercises < 2 ||
      estimateDuration(projected).totalMinutes <= budget + EPSILON
    ) {
      blocks.push(makeSingle(exercise));
      selected.add(entry.exerciseId);
    }
  }

  // 4. Fit time: pair opposing accessories, drop, reduce sets.
  const fitted = fitBlocksToBudget(blocks, budget, tags);

  // 5. Final numbers: rest and per-block minutes from the one duration function.
  const durations = estimateDuration(fitted);
  const finalBlocks: PlanBlock[] = fitted.map((block, index) => {
    const first = block.exercises[0];
    const restSeconds =
      block.kind === "superset"
        ? PLANNER_CONFIG.restSeconds.supersetPair
        : first
          ? PLANNER_CONFIG.restSeconds[first.role]
          : PLANNER_CONFIG.restSeconds.accessory;
    return {
      kind: block.kind,
      restSeconds,
      estimatedMinutes: roundTo(durations.blockMinutes[index] ?? 0, 1),
      exercises: block.exercises.map((exercise) => ({ ...exercise })),
    };
  });

  const allExercises = finalBlocks.flatMap((block) => block.exercises);
  const plannedSets = allExercises.reduce((sum, exercise) => sum + exercise.sets, 0);
  const label = focusLabel(focus);
  const primaryNames = allExercises
    .filter((exercise) => exercise.role === "primary")
    .map((exercise) => exercise.exerciseName);

  const title = truncate(`${label} · ${request.minutes} min`, 60);
  const focusSummary = truncate(
    `${allExercises.length} exercises, ${plannedSets} working sets, about ${Math.round(durations.totalMinutes)} min. Focus: ${label}.`,
    140,
  );

  const rationaleParts: string[] = [
    `Built from your training history through ${context.athlete.today}.`,
  ];
  if (context.balance.underTrained.length > 0) {
    rationaleParts.push(
      `Lower recent volume in: ${context.balance.underTrained
        .slice(0, 3)
        .map(patternLabel)
        .join(", ")}.`,
    );
  }
  if (primaryNames.length > 0) {
    rationaleParts.push(`Main lifts: ${primaryNames.join(" and ")}.`);
  }
  if (context.habits.medianSessionMinutes !== null) {
    rationaleParts.push(
      `Your usual session is about ${Math.round(context.habits.medianSessionMinutes)} minutes.`,
    );
  }
  if (context.neglected.length > 0) {
    rationaleParts.push(`${context.neglected.length} exercise(s) are due for a return.`);
  }
  const rationale = truncate(rationaleParts.join(" "), 900);

  const hasDeload = allExercises.some((exercise) => exercise.loadSource === "deload_after_gap");
  const primaryName = primaryNames[0];
  const nextStep = truncate(
    hasDeload
      ? "Start easier this week after your break, then add a rep or a little weight next time."
      : primaryName
        ? `Log each set as you finish. Next time, aim to add a rep or a little weight to ${primaryName}.`
        : "Log each set as you finish it, and aim to add a rep next time.",
    200,
  );

  const resolvedIdentity = identity ?? {
    id: "",
    createdAt: `${context.athlete.today}T00:00:00.000Z`,
  };

  return {
    id: resolvedIdentity.id,
    createdAt: resolvedIdentity.createdAt,
    source: "engine",
    title,
    focusSummary,
    rationale,
    nextStep,
    estimatedMinutes: Math.round(durations.totalMinutes),
    request: { ...request, avoid: [...request.avoid] },
    blocks: finalBlocks,
  };
}

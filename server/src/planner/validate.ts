import { stripMarkdown } from "../markdown.ts";
import { PLANNER_CONFIG } from "./config.ts";
import { clamp } from "./dates.ts";
import { estimateDuration } from "./engine/duration.ts";
import { suggestLoad } from "./engine/loads.ts";
import type {
  CatalogExercise,
  Plan,
  PlanBlock,
  PlanExercise,
  PlanRequest,
  PlanningContext,
} from "./types.ts";
import {
  PLAN_ROLES,
  avoidMatchesExercise,
  focusMatchesExercise,
  type PlanRole,
} from "./vocab.ts";

export interface ValidateIdentity {
  id: string;
  createdAt: string;
}

export type ValidateResult =
  | { plan: Plan; fixes: string[]; warnings: string[] }
  | { error: string; fixes: string[]; warnings: string[] };

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const cleaned = stripMarkdown(value)
    .replace(/\*\*|__|`|#/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tagsForCatalog(catalog: readonly CatalogExercise[]) {
  const tags: Record<string, ReturnType<typeof buildTag>> = {};
  function buildTag(entry: CatalogExercise) {
    return {
      movementPattern: entry.movementPattern,
      primaryMuscles: [...entry.primaryMuscles],
      equipment: entry.equipment,
      isCompound: entry.isCompound,
      isUnilateral: entry.isUnilateral,
      tagSource: entry.tagSource,
    };
  }
  for (const entry of catalog) tags[entry.exerciseId] = buildTag(entry);
  return tags;
}

function countExercises(blocks: readonly PlanBlock[]): number {
  return blocks.reduce((sum, block) => sum + block.exercises.length, 0);
}

function dropLastExercise(blocks: PlanBlock[], fixes: string[]): PlanBlock[] {
  for (let blockIndex = blocks.length - 1; blockIndex >= 0; blockIndex -= 1) {
    const block = blocks[blockIndex];
    if (!block) continue;
    if (block.exercises.length === 0) {
      blocks.splice(blockIndex, 1);
      continue;
    }
    const removed = block.exercises.pop();
    if (removed) fixes.push(`dropped ${removed.exerciseName} to fit the time`);
    if (block.exercises.length === 0) blocks.splice(blockIndex, 1);
    else if (block.exercises.length === 1) block.kind = "single";
    break;
  }
  return blocks;
}

function reduceOneSet(blocks: PlanBlock[], fixes: string[]): boolean {
  for (let blockIndex = blocks.length - 1; blockIndex >= 0; blockIndex -= 1) {
    const block = blocks[blockIndex];
    if (!block) continue;
    for (let exerciseIndex = block.exercises.length - 1; exerciseIndex >= 0; exerciseIndex -= 1) {
      const exercise = block.exercises[exerciseIndex];
      if (!exercise) continue;
      const minimum = PLANNER_CONFIG.setBounds[exercise.role][0];
      if (exercise.sets > minimum) {
        exercise.sets -= 1;
        fixes.push(`reduced ${exercise.exerciseName} to ${exercise.sets} sets to fit the time`);
        return true;
      }
    }
  }
  return false;
}

/**
 * Validate and assemble an AI draft into a complete `Plan`.
 *
 * The draft only chooses exercises, order, grouping, sets and the "why" text.
 * Every rep, weight, rest and minute comes from the engine, always.
 */
export function validateAndAssemble(
  draft: unknown,
  context: PlanningContext,
  request: PlanRequest,
  identity?: ValidateIdentity,
): ValidateResult {
  const fixes: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(draft) || !Array.isArray(draft.blocks)) {
    return { error: "bad_shape", fixes, warnings };
  }

  const catalogById = new Map(context.catalog.map((entry) => [entry.exerciseId, entry]));
  const tags = tagsForCatalog(context.catalog);
  const seen = new Set<string>();

  interface RawExercise {
    exerciseId: string;
    role: PlanRole;
    sets: number;
    why: string;
  }
  interface RawBlock {
    kind: "single" | "superset";
    exercises: RawExercise[];
  }

  const rawBlocks: RawBlock[] = [];
  for (const rawBlock of draft.blocks) {
    if (!isRecord(rawBlock) || !Array.isArray(rawBlock.exercises)) continue;
    const kind: "single" | "superset" = rawBlock.kind === "superset" ? "superset" : "single";
    if (rawBlock.kind !== undefined && rawBlock.kind !== "single" && rawBlock.kind !== "superset") {
      fixes.push("changed an unknown block kind to single");
    }
    const exercises: RawExercise[] = [];
    for (const rawExercise of rawBlock.exercises) {
      if (!isRecord(rawExercise)) continue;
      const exerciseId = typeof rawExercise.exercise_id === "string" ? rawExercise.exercise_id : "";
      if (!exerciseId) {
        fixes.push("dropped an exercise without an id");
        continue;
      }
      const entry = catalogById.get(exerciseId);
      if (!entry || avoidMatchesExercise(request.avoid, exerciseId, entry)) {
        fixes.push(`dropped exercise ${exerciseId} (not in catalog or avoided)`);
        continue;
      }
      if (seen.has(exerciseId)) {
        fixes.push(`dropped duplicate exercise ${entry.name}`);
        continue;
      }
      seen.add(exerciseId);

      let role: PlanRole = "accessory";
      if (typeof rawExercise.role === "string" && (PLAN_ROLES as readonly string[]).includes(rawExercise.role)) {
        role = rawExercise.role as PlanRole;
      } else {
        fixes.push(`set ${entry.name} to accessory (unknown role)`);
      }
      if (role === "primary" && entry.tagSource === "unknown") {
        role = "accessory";
        fixes.push(`demoted ${entry.name} from primary (unknown movement tag)`);
      }
      if (role === "primary" && !entry.isCompound) {
        role = "isolation";
        fixes.push(`demoted ${entry.name} from primary (not compound)`);
      }

      const bounds = PLANNER_CONFIG.setBounds[role];
      let sets: number;
      if (typeof rawExercise.sets === "number" && Number.isFinite(rawExercise.sets)) {
        sets = Math.round(rawExercise.sets);
      } else {
        sets = PLANNER_CONFIG.defaultSets[role];
        fixes.push(`set ${entry.name} to ${sets} sets (missing sets)`);
      }
      const clamped = clamp(sets, bounds[0], bounds[1]);
      if (clamped !== sets) fixes.push(`clamped ${entry.name} sets to ${clamped}`);
      const adjusted = clamp(
        clamped + PLANNER_CONFIG.energyAdjust[request.energy],
        bounds[0],
        bounds[1],
      );
      if (adjusted !== clamped) fixes.push(`adjusted ${entry.name} sets to ${adjusted} for energy`);

      const why = cleanText(rawExercise.why, 160);
      exercises.push({ exerciseId, role, sets: adjusted, why });
    }
    if (exercises.length === 0) continue;

    if (kind === "superset" && exercises.length !== 2) {
      fixes.push("split a superset that did not have exactly 2 exercises");
      for (const exercise of exercises) rawBlocks.push({ kind: "single", exercises: [exercise] });
    } else {
      rawBlocks.push({ kind, exercises });
    }
  }

  if (rawBlocks.length === 0) {
    return { error: "no_valid_exercises", fixes, warnings };
  }

  // Build complete exercises: numbers always come from suggestLoad.
  const blocks: PlanBlock[] = rawBlocks.map((rawBlock) => ({
    kind: rawBlock.kind,
    restSeconds: 0,
    estimatedMinutes: 0,
    exercises: rawBlock.exercises.map((rawExercise) => {
      const entry = catalogById.get(rawExercise.exerciseId) as CatalogExercise;
      const suggestion = suggestLoad(
        rawExercise.exerciseId,
        context.history ?? [],
        tags,
        rawExercise.role,
        context.athlete.weightUnit,
        context.athlete.today,
        entry.name,
      );
      const exercise: PlanExercise = {
        exerciseId: entry.exerciseId,
        exerciseName: entry.name,
        role: rawExercise.role,
        sets: rawExercise.sets,
        repMin: suggestion.repMin,
        repMax: suggestion.repMax,
        weight: suggestion.weight,
        weightUnit: suggestion.weightUnit,
        loadSource: suggestion.loadSource,
        loadReason: suggestion.loadReason,
        why: rawExercise.why || "Chosen for this session.",
        lastPerformance: suggestion.lastPerformance,
        e1rmEstimate: suggestion.e1rmEstimate,
      };
      return exercise;
    }),
  }));

  // Fit time: reduce sets on last blocks toward minimum, then drop last exercises.
  const budget = request.minutes * PLANNER_CONFIG.timeTolerance;
  let guard = 0;
  while (estimateDuration(blocks).totalMinutes > budget + 1e-9 && guard < 300) {
    if (reduceOneSet(blocks, fixes)) {
      guard += 1;
      continue;
    }
    if (countExercises(blocks) > 2) {
      dropLastExercise(blocks, fixes);
      guard += 1;
      continue;
    }
    break;
  }

  if (estimateDuration(blocks).totalMinutes < request.minutes * 0.7) {
    warnings.push("This plan is shorter than the time you asked for.");
  }

  if (countExercises(blocks) < 2) {
    return { error: "too_few_exercises", fixes, warnings };
  }

  if (request.focus !== "auto") {
    const matchesFocus = blocks
      .flatMap((block) => block.exercises)
      .some((exercise) => {
        const entry = catalogById.get(exercise.exerciseId);
        return entry !== undefined && focusMatchesExercise(request.focus, entry);
      });
    if (!matchesFocus) {
      return { error: "focus_mismatch", fixes, warnings };
    }
  }

  const durations = estimateDuration(blocks);
  const finalBlocks: PlanBlock[] = blocks.map((block, index) => {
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
      estimatedMinutes: Math.round((durations.blockMinutes[index] ?? 0) * 10) / 10,
      exercises: block.exercises,
    };
  });

  const title = cleanText(draft.title, 60) || "Workout plan";
  const allExercises = finalBlocks.flatMap((block) => block.exercises);
  const focusSummary =
    cleanText(draft.focus_summary, 140) ||
    `${allExercises.length} exercises, about ${Math.round(durations.totalMinutes)} min.`;
  const rationale =
    cleanText(draft.rationale, 900) || "Built by the AI coach from your training history.";
  const nextStep =
    cleanText(draft.next_step, 200) || "Start the workout and log each set.";

  const resolvedIdentity = identity ?? {
    id: "",
    createdAt: `${context.athlete.today}T00:00:00.000Z`,
  };

  const plan: Plan = {
    id: resolvedIdentity.id,
    createdAt: resolvedIdentity.createdAt,
    source: "ai",
    title,
    focusSummary,
    rationale,
    nextStep,
    estimatedMinutes: Math.round(durations.totalMinutes),
    request: { ...request, avoid: [...request.avoid] },
    blocks: finalBlocks,
  };

  return { plan, fixes, warnings };
}

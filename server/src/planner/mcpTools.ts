import type { Pool } from "pg";
import { ToolInputError } from "../tool-error.ts";
import { PLANNER_CONFIG } from "./config.ts";
import { assemblePlanningContext, loadPlannerData } from "./context.ts";
import { clamp, daysBetween, roundTo, toDateOnly } from "./dates.ts";
import { estimateDuration, type DurationBlockInput } from "./engine/duration.ts";
import { suggestLoad } from "./engine/loads.ts";
import type { LoadSuggestion, PlanRequest } from "./types.ts";
import {
  PLAN_FOCUSES,
  PLAN_ROLES,
  type PlanFocus,
  type PlanRole,
} from "./vocab.ts";

/**
 * Read-only planner tools for the n8n Planner workflow.
 *
 * Every query runs on the coach pool (`ph_coach_ro`), filtered to the user
 * resolved from `session_token`. Nothing here writes.
 */

const DEFAULT_DAYS = 60;
const MAX_DAYS = 120;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArg(args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new ToolInputError(`"${name}" is required and must be a non-empty string.`);
  }
  return value.trim();
}

function numberArg(
  args: Record<string, unknown>,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) throw new ToolInputError(`"${name}" must be a number.`);
  return clamp(Math.trunc(parsed), min, max);
}

function stringArrayArg(
  args: Record<string, unknown>,
  name: string,
  options: { required?: boolean; max: number },
): string[] {
  const value = args[name];
  if (value === undefined || value === null) {
    if (options.required) throw new ToolInputError(`"${name}" is required.`);
    return [];
  }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new ToolInputError(`"${name}" must be an array of strings.`);
  }
  const raw = value as string[];
  if (raw.length > options.max) {
    throw new ToolInputError(`"${name}" accepts at most ${options.max} items.`);
  }
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (trimmed && !result.includes(trimmed)) result.push(trimmed);
  }
  return result;
}

function focusArg(args: Record<string, unknown>): PlanFocus {
  const value = args.focus;
  if (value === undefined || value === null || value === "") return "auto";
  if (typeof value !== "string" || !(PLAN_FOCUSES as readonly string[]).includes(value)) {
    throw new ToolInputError(`"focus" must be one of: ${PLAN_FOCUSES.join(", ")}.`);
  }
  return value as PlanFocus;
}

async function catalogFor(pool: Pool, userId: string, today: string, focus: PlanFocus) {
  const data = await loadPlannerData(pool, userId, today);
  const request: PlanRequest = { minutes: 45, focus, energy: "normal", avoid: [] };
  return { data, context: assemblePlanningContext(data, request, today) };
}

export async function getExerciseCatalogTool(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
  today: string,
): Promise<unknown> {
  const focus = focusArg(args);
  const { context } = await catalogFor(pool, userId, today, focus);
  return { focus, catalog: context.catalog };
}

export async function getExerciseRecencyTool(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
  today: string,
): Promise<unknown> {
  const requested = stringArrayArg(args, "exercise_ids", { max: 50 });
  const data = await loadPlannerData(pool, userId, today);
  const wanted = requested.length > 0 ? new Set(requested) : null;

  const recency = data.exercises
    .filter((exercise) => (wanted ? wanted.has(exercise.exerciseId) : true))
    .map((exercise) => {
      const row = data.recency[exercise.exerciseId];
      const tag = data.tags[exercise.exerciseId];
      return {
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        movementPattern: tag?.movementPattern ?? "other",
        daysSinceLast: row?.daysSinceLast ?? null,
        sessionsLast56d: row?.sessionsLast56d ?? 0,
        lastDate: row?.lastDate ?? null,
      };
    })
    .sort((a, b) => a.exerciseId.localeCompare(b.exerciseId));

  return { recency };
}

export async function getTrainingBalanceTool(
  pool: Pool,
  userId: string,
  _args: Record<string, unknown>,
  today: string,
): Promise<unknown> {
  const data = await loadPlannerData(pool, userId, today);
  return {
    today,
    patterns: data.balance.patterns,
    muscles: data.balance.muscles,
    underTrained: data.balance.underTrained,
    totalSets7: data.balance.totalSets7,
    totalSets28: data.balance.totalSets28,
    totalSets120: data.balance.totalSets120,
  };
}

export async function getHabitsTool(
  pool: Pool,
  userId: string,
  _args: Record<string, unknown>,
  today: string,
): Promise<unknown> {
  const data = await loadPlannerData(pool, userId, today);
  return { ...data.habits };
}

export async function getLoadSuggestionsTool(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
  today: string,
): Promise<unknown> {
  const ids = stringArrayArg(args, "exercise_ids", { required: true, max: 12 });
  if (ids.length === 0) throw new ToolInputError(`"exercise_ids" must contain at least one id.`);

  let roles: PlanRole[] | null = null;
  if (args.roles !== undefined && args.roles !== null) {
    if (!Array.isArray(args.roles) || args.roles.some((item) => typeof item !== "string")) {
      throw new ToolInputError(`"roles" must be an array of role strings.`);
    }
    const rawRoles = args.roles as string[];
    if (rawRoles.some((role) => !(PLAN_ROLES as readonly string[]).includes(role))) {
      throw new ToolInputError(`"roles" values must be primary, accessory or isolation.`);
    }
    roles = rawRoles as PlanRole[];
  }

  const data = await loadPlannerData(pool, userId, today);
  const byId = new Map(data.exercises.map((exercise) => [exercise.exerciseId, exercise]));
  const suggestions: LoadSuggestion[] = [];

  ids.forEach((exerciseId, index) => {
    const exercise = byId.get(exerciseId);
    if (!exercise) return;
    const role: PlanRole = roles?.[index] ?? "accessory";
    suggestions.push(
      suggestLoad(
        exerciseId,
        data.history,
        data.tags,
        role,
        data.weightUnit,
        today,
        exercise.name,
      ),
    );
  });

  return suggestions;
}

export async function estimateDurationTool(
  _pool: Pool,
  _userId: string,
  args: Record<string, unknown>,
  _today: string,
): Promise<unknown> {
  const rawBlocks = args.blocks;
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0 || rawBlocks.length > 20) {
    throw new ToolInputError(`"blocks" must be an array of 1 to 20 blocks.`);
  }
  const minutesRaw = args.minutes;
  if (typeof minutesRaw !== "number" || !Number.isInteger(minutesRaw)) {
    throw new ToolInputError(`"minutes" is required and must be an integer.`);
  }
  if (minutesRaw < PLANNER_CONFIG.minMinutes || minutesRaw > PLANNER_CONFIG.maxMinutes) {
    throw new ToolInputError(
      `"minutes" must be between ${PLANNER_CONFIG.minMinutes} and ${PLANNER_CONFIG.maxMinutes}.`,
    );
  }

  const blocks: DurationBlockInput[] = [];
  for (const rawBlock of rawBlocks) {
    if (!isRecord(rawBlock) || !Array.isArray(rawBlock.exercises) || rawBlock.exercises.length === 0) {
      throw new ToolInputError("Each block needs a non-empty exercises array.");
    }
    const kind: "single" | "superset" =
      rawBlock.kind === "superset" ? "superset" : "single";
    const exercises = rawBlock.exercises.map((rawExercise) => {
      if (!isRecord(rawExercise)) throw new ToolInputError("Each exercise must be an object.");
      let role: PlanRole = "accessory";
      if (typeof rawExercise.role === "string") {
        if (!(PLAN_ROLES as readonly string[]).includes(rawExercise.role)) {
          throw new ToolInputError("Exercise role must be primary, accessory or isolation.");
        }
        role = rawExercise.role as PlanRole;
      }
      const sets = rawExercise.sets;
      if (typeof sets !== "number" || !Number.isInteger(sets) || sets < 1 || sets > 10) {
        throw new ToolInputError("Exercise sets must be an integer from 1 to 10.");
      }
      const range = PLANNER_CONFIG.repRanges[role];
      const repMin =
        typeof rawExercise.repMin === "number" && Number.isFinite(rawExercise.repMin)
          ? rawExercise.repMin
          : range[0];
      const repMax =
        typeof rawExercise.repMax === "number" && Number.isFinite(rawExercise.repMax)
          ? rawExercise.repMax
          : range[1];
      return { role, sets, repMin, repMax };
    });
    blocks.push({ kind, exercises });
  }

  const estimate = estimateDuration(blocks);
  const fits = estimate.totalMinutes <= minutesRaw * PLANNER_CONFIG.timeTolerance;
  return {
    requestedMinutes: minutesRaw,
    maxMinutes: roundTo(minutesRaw * PLANNER_CONFIG.timeTolerance, 2),
    totalMinutes: roundTo(estimate.totalMinutes, 2),
    blocks: estimate.blockMinutes.map((value) => roundTo(value, 2)),
    fits,
  };
}

function isWarmup(set: { setTypeName?: string | null; countsForPrs?: boolean | null }): boolean {
  if ((set.setTypeName ?? "").toLowerCase().includes("warm")) return true;
  return set.countsForPrs === false;
}

export async function getExerciseHistoryTool(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
  today: string,
): Promise<unknown> {
  const exerciseId = stringArg(args, "exercise_id");
  const days = numberArg(args, "days", DEFAULT_DAYS, 1, MAX_DAYS);
  const data = await loadPlannerData(pool, userId, today);
  const exercise = data.exercises.find((item) => item.exerciseId === exerciseId);
  if (!exercise) {
    return { exerciseId, found: false, sessions: [] };
  }

  const sessions: Array<{
    workoutId: string;
    date: string;
    sets: Array<{ weight: number; reps: number }>;
    summary: string;
  }> = [];

  for (const session of data.history) {
    if (daysBetween(today, session.date) > days) continue;
    const entry = session.exercises.find((item) => item.exerciseId === exerciseId);
    if (!entry) continue;
    const sets = entry.sets.filter(
      (set) => set.completed === true && set.reps > 0 && !isWarmup(set),
    );
    if (sets.length === 0) continue;
    const reps = sets.map((set) => set.reps);
    const minReps = Math.min(...reps);
    const maxReps = Math.max(...reps);
    const topWeight = Math.max(...sets.map((set) => set.weight));
    const repsText = minReps === maxReps ? `${minReps}` : `${minReps}-${maxReps}`;
    const summary =
      topWeight > 0
        ? `${sets.length}x${repsText} @ ${topWeight} ${data.weightUnit}`
        : `${sets.length}x${repsText} bodyweight`;
    sessions.push({
      workoutId: session.workoutId,
      date: toDateOnly(session.date),
      sets: sets.map((set) => ({ weight: set.weight, reps: set.reps })),
      summary,
    });
  }

  return {
    exerciseId,
    exerciseName: exercise.name,
    found: true,
    days,
    sessions,
  };
}

import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../http.ts";
import { HttpError, readJson, sendJson, sendNoContent } from "../http.ts";
import { requireUser } from "../auth.ts";
import { secretEquals } from "../passwords.ts";
import { todayInTimeZone } from "../time.ts";
import { getAiLock, aiBusyExtra } from "../ai/aiLock.ts";
import { PLANNER_CONFIG } from "../planner/config.ts";
import {
  buildPlanningContext,
  countCompletedWorkouts,
  loadPlannerData,
} from "../planner/context.ts";
import { buildEnginePlan } from "../planner/engine/plan.ts";
import { suggestLoad } from "../planner/engine/loads.ts";
import {
  buildPlannerPayload,
  callPlannerWebhook,
  parseAiPlanDraft,
  PlannerAiError,
} from "../planner/ai.ts";
import { validateAndAssemble } from "../planner/validate.ts";
import type { LoadSuggestion, Plan, PlanRequest, PlanningContext } from "../planner/types.ts";
import {
  PLAN_ENERGIES,
  PLAN_FOCUSES,
  type PlanEnergy,
  type PlanFocus,
  type PlanRole,
} from "../planner/vocab.ts";

const FALLBACK_WARNING =
  "The AI coach was unavailable, so this plan was built from your history by the standard planner.";
const NOT_ENOUGH_MESSAGE =
  "Log a few workouts first and I can build a plan from your history.";
const MAX_AVOID = 20;
const MAX_LOAD_IDS = 12;
const MAX_LOAD_IDS_ACCEPTED = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requirePlannerEnabled(app: App): void {
  if (!app.config.plannerEnabled) throw new HttpError(403, "planner_disabled");
}

export function parsePlanRequest(body: unknown): PlanRequest {
  if (!isRecord(body)) throw new HttpError(400, "bad_request");

  const minutes = body.minutes;
  if (
    typeof minutes !== "number" ||
    !Number.isInteger(minutes) ||
    minutes < PLANNER_CONFIG.minMinutes ||
    minutes > PLANNER_CONFIG.maxMinutes
  ) {
    throw new HttpError(400, "bad_request");
  }

  const focusValue = body.focus === undefined ? "auto" : body.focus;
  if (typeof focusValue !== "string" || !(PLAN_FOCUSES as readonly string[]).includes(focusValue)) {
    throw new HttpError(400, "bad_request");
  }
  const energyValue = body.energy === undefined ? "normal" : body.energy;
  if (typeof energyValue !== "string" || !(PLAN_ENERGIES as readonly string[]).includes(energyValue)) {
    throw new HttpError(400, "bad_request");
  }

  let avoid: string[] = [];
  if (body.avoid !== undefined) {
    if (
      !Array.isArray(body.avoid) ||
      body.avoid.length > MAX_AVOID ||
      body.avoid.some((item) => typeof item !== "string")
    ) {
      throw new HttpError(400, "bad_request");
    }
    avoid = (body.avoid as string[]).map((item) => item.trim()).filter(Boolean);
  }

  let note: string | undefined;
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== "string" || body.note.length > 200) {
      throw new HttpError(400, "bad_request");
    }
    note = body.note;
  }

  const request: PlanRequest = {
    minutes,
    focus: focusValue as PlanFocus,
    energy: energyValue as PlanEnergy,
    avoid,
  };
  if (note !== undefined) request.note = note;
  return request;
}

async function plansToday(app: App, userId: string): Promise<number> {
  const { rows } = await app.api.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
       FROM workout_plans
      WHERE user_id = $1
        AND created_at >= date_trunc('day', NOW() AT TIME ZONE $2::text) AT TIME ZONE $2::text`,
    [userId, app.config.timezone],
  );
  return Number(rows[0]?.count ?? 0);
}

interface AiAttempt {
  plan: Plan;
  raw: unknown;
  fixes: string[];
  warnings: string[];
}

/** Call the webhook once, with one retry only for parse/validation failures. */
async function tryAiPlan(
  app: App,
  payload: Record<string, unknown>,
  context: PlanningContext,
  request: PlanRequest,
  identity: { id: string; createdAt: string },
): Promise<AiAttempt | null> {
  const options = {
    url: app.config.n8nPlannerWebhookUrl,
    secret: app.config.n8nWebhookSecret,
    timeoutMs: app.config.plannerAiTimeoutMs,
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let raw: unknown;
    try {
      raw = await callPlannerWebhook(options, payload);
    } catch (error) {
      if (error instanceof PlannerAiError && error.retryable && attempt === 0) continue;
      return null;
    }

    const parsed = parseAiPlanDraft(raw);
    if (!parsed.ok) {
      if (attempt === 0) continue;
      return null;
    }

    const result = validateAndAssemble(parsed.draft, context, request, identity);
    if ("error" in result) {
      if (attempt === 0) continue;
      return null;
    }
    return { plan: result.plan, raw, fixes: result.fixes, warnings: result.warnings };
  }
  return null;
}

export async function handleCreatePlan(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const body = await readJson(req);
  const request = parsePlanRequest(body);
  requirePlannerEnabled(app);

  if ((await plansToday(app, auth.user.id)) >= app.config.plannerDailyLimit) {
    throw new HttpError(429, "planner_limit");
  }

  if ((await countCompletedWorkouts(app.api, auth.user.id)) === 0) {
    throw new HttpError(422, "not_enough_data", undefined, { message: NOT_ENOUGH_MESSAGE });
  }

  const today = todayInTimeZone(app.config.timezone);
  const context = await buildPlanningContext(app.api, auth.user.id, request, today);
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const identity = { id, createdAt };

  let plan: Plan;
  let warnings: string[] = [];
  let source: "ai" | "engine";
  let aiRaw: unknown = null;
  let validation: unknown = null;

  if (!app.config.plannerAiEnabled) {
    plan = buildEnginePlan(request, context, identity);
    source = "engine";
  } else {
    const lock = getAiLock();
    const lease = lock.tryAcquire(auth.user.id, "planner");
    if (!lease.ok) {
      throw new HttpError(
        409,
        "ai_busy",
        undefined,
        aiBusyExtra(lease.active, app.config.plannerAiTimeoutMs),
      );
    }
    try {
      const payload = buildPlannerPayload({
        sessionToken: auth.token,
        displayName: auth.user.displayName,
        today,
        weightUnit: context.athlete.weightUnit,
        request,
        context,
      });
      const aiAttempt = await tryAiPlan(app, payload, context, request, identity);
      if (aiAttempt) {
        plan = aiAttempt.plan;
        source = "ai";
        aiRaw = aiAttempt.raw;
        warnings = aiAttempt.warnings;
        validation = { fixes: aiAttempt.fixes, warnings: aiAttempt.warnings };
      } else {
        source = "engine";
        plan = buildEnginePlan(request, context, identity);
        warnings = [FALLBACK_WARNING];
        validation = { fixes: [], warnings };
      }
    } finally {
      lock.release(auth.user.id, lease.requestId);
    }
  }

  if (source === "engine" && validation === null) {
    validation = { fixes: [], warnings };
  }

  await app.api.query(
    `INSERT INTO workout_plans
       (id, user_id, status, source, request, plan, context, ai_raw, validation, workout_id)
     VALUES ($1, $2, 'draft', $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, NULL)`,
    [
      id,
      auth.user.id,
      source,
      JSON.stringify(request),
      JSON.stringify(plan),
      JSON.stringify(context),
      aiRaw === null ? null : JSON.stringify(aiRaw),
      JSON.stringify(validation),
    ],
  );

  sendJson(req, res, 200, { plan, warnings });
}

export async function handlePlanLoad(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const body = await readJson(req);
  requirePlannerEnabled(app);

  if (
    !isRecord(body) ||
    !Array.isArray(body.exercise_ids) ||
    body.exercise_ids.some((item) => typeof item !== "string")
  ) {
    throw new HttpError(400, "bad_request");
  }
  const rawIds = body.exercise_ids as string[];
  if (rawIds.length > MAX_LOAD_IDS_ACCEPTED) throw new HttpError(400, "bad_request");

  const ids: string[] = [];
  for (const raw of rawIds) {
    const id = raw.trim();
    if (id && !ids.includes(id)) ids.push(id);
  }
  const bounded = ids.slice(0, MAX_LOAD_IDS);

  const today = todayInTimeZone(app.config.timezone);
  const data = await loadPlannerData(app.api, auth.user.id, today);
  const byId = new Map(data.exercises.map((exercise) => [exercise.exerciseId, exercise]));
  const role: PlanRole = "accessory";

  const suggestions: Array<Omit<LoadSuggestion, "lastPerformance" | "e1rmEstimate">> = [];
  for (const exerciseId of bounded) {
    const exercise = byId.get(exerciseId);
    if (!exercise) continue;
    const suggestion = suggestLoad(
      exerciseId,
      data.history,
      data.tags,
      role,
      data.weightUnit,
      today,
      exercise.name,
    );
    suggestions.push({
      exerciseId,
      exerciseName: exercise.name,
      sets: suggestion.sets,
      repMin: suggestion.repMin,
      repMax: suggestion.repMax,
      weight: suggestion.weight,
      weightUnit: suggestion.weightUnit,
      loadSource: suggestion.loadSource,
      loadReason: suggestion.loadReason,
    });
  }

  sendJson(req, res, 200, suggestions);
}

interface PlanListRow {
  id: string;
  created_at: Date | string;
  status: string;
  source: "ai" | "engine";
  plan: Plan;
  workout_id: string | null;
  title: string | null;
  estimated_minutes: number | null;
  completed_sets: number | null;
}

export async function handleListPlans(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  requirePlannerEnabled(app);

  const requested = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const limit = Math.min(50, Math.max(1, Number.isFinite(requested) ? requested : 10));

  const { rows } = await app.api.query<PlanListRow>(
    `SELECT wp.id, wp.created_at, wp.status, wp.source, wp.plan, wp.workout_id,
            (wp.plan->>'title') AS title,
            COALESCE((wp.plan->>'estimatedMinutes')::int, 0) AS estimated_minutes,
            (SELECT COUNT(*)::int
               FROM sets s
               JOIN workout_exercises we
                 ON we.id = s.workout_exercise_id AND we.user_id = s.user_id
              WHERE s.user_id = wp.user_id AND we.workout_id = wp.workout_id
                AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND s.completed) AS completed_sets
       FROM workout_plans wp
      WHERE wp.user_id = $1
      ORDER BY wp.created_at DESC, wp.id DESC
      LIMIT $2`,
    [auth.user.id, limit],
  );

  sendJson(
    req,
    res,
    200,
    rows.map((row) => {
      const plannedSets = Array.isArray(row.plan?.blocks)
        ? row.plan.blocks.reduce(
            (sum, block) =>
              sum +
              (Array.isArray(block.exercises)
                ? block.exercises.reduce(
                    (inner, exercise) => inner + (Number(exercise.sets) || 0),
                    0,
                  )
                : 0),
            0,
          )
        : 0;
      return {
        id: row.id,
        created_at: new Date(row.created_at).toISOString(),
        status: row.status,
        title: row.title ?? row.plan?.title ?? "Workout plan",
        source: row.source,
        estimated_minutes: Number(row.estimated_minutes ?? row.plan?.estimatedMinutes ?? 0),
        plannedSets,
        completedSets: row.workout_id ? Number(row.completed_sets ?? 0) : null,
      };
    }),
  );
}

export async function handleGetPlan(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
  id: string,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  requirePlannerEnabled(app);

  const { rows } = await app.api.query<{ plan: Plan }>(
    `SELECT plan FROM workout_plans WHERE id = $1 AND user_id = $2`,
    [id, auth.user.id],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "not_found");
  sendJson(req, res, 200, row.plan);
}

const PLAN_STATUS_VALUES = ["started", "completed", "discarded"] as const;

export async function handlePlanStatus(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
  id: string,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const body = await readJson(req);
  requirePlannerEnabled(app);

  if (!isRecord(body) || typeof body.status !== "string") {
    throw new HttpError(400, "bad_request");
  }
  if (!(PLAN_STATUS_VALUES as readonly string[]).includes(body.status)) {
    throw new HttpError(400, "bad_request");
  }
  let workoutId: string | null = null;
  if (body.workout_id !== undefined && body.workout_id !== null) {
    if (typeof body.workout_id !== "string") throw new HttpError(400, "bad_request");
    const trimmed = body.workout_id.trim();
    workoutId = trimmed ? trimmed : null;
  }

  const { rows } = await app.api.query<{ id: string }>(
    `UPDATE workout_plans
        SET status = $3,
            workout_id = COALESCE($4::text, workout_id),
            updated_at = NOW()
      WHERE id = $1 AND user_id = $2
      RETURNING id`,
    [id, auth.user.id, body.status, workoutId],
  );
  if (rows.length === 0) throw new HttpError(404, "not_found");
  sendNoContent(req, res);
}

export async function handleAiStatus(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  requirePlannerEnabled(app);
  const status = getAiLock().status(auth.user.id);
  sendJson(req, res, 200, {
    busy: status.busy,
    activeKind: status.activeKind,
    startedAt: status.startedAt === null ? null : new Date(status.startedAt).toISOString(),
  });
}

/** `POST /internal/planner/debug` on the MCP listener (`:8081`). */
export async function handlePlannerDebug(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const headerSecret = req.headers["x-internal-secret"];
  const provided =
    (typeof headerSecret === "string" ? headerSecret : "") ||
    (String(req.headers.authorization ?? "").startsWith("Bearer ")
      ? String(req.headers.authorization).slice("Bearer ".length).trim()
      : "");
  if (!app.config.internalSecret || !secretEquals(provided, app.config.internalSecret)) {
    throw new HttpError(401, "unauthorized");
  }

  const body = await readJson(req);
  if (!isRecord(body) || typeof body.username !== "string" || body.username.trim() === "") {
    throw new HttpError(400, "bad_request");
  }
  let minutes = 45;
  if (body.minutes !== undefined) {
    if (
      typeof body.minutes !== "number" ||
      !Number.isInteger(body.minutes) ||
      body.minutes < PLANNER_CONFIG.minMinutes ||
      body.minutes > PLANNER_CONFIG.maxMinutes
    ) {
      throw new HttpError(400, "bad_request");
    }
    minutes = body.minutes;
  }
  requirePlannerEnabled(app);

  const { rows } = await app.admin.query<{ id: string }>(
    `SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
    [body.username.trim()],
  );
  const user = rows[0];
  if (!user) throw new HttpError(404, "not_found");

  const today = todayInTimeZone(app.config.timezone);
  const request: PlanRequest = { minutes, focus: "auto", energy: "normal", avoid: [] };
  const context = await buildPlanningContext(app.admin, user.id, request, today);
  const enginePlan = buildEnginePlan(request, context, {
    id: "debug-preview",
    createdAt: new Date().toISOString(),
  });
  sendJson(req, res, 200, { context, enginePlan });
}

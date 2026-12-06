import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../http.ts";
import { HttpError, readJson, sendJson } from "../http.ts";
import { requireUser } from "../auth.ts";
import { stripMarkdown } from "../markdown.ts";
import { secretEquals } from "../passwords.ts";
import {
  buildCoachPayload,
  extractAnswer,
  type CoachHistoryTurn,
} from "../coach-payload.ts";
import { todayInTimeZone } from "../time.ts";

/** The app waits 95 s, so the webhook budget is 90 s. */
const COACH_TIMEOUT_MS = 90_000;

const MAX_QUESTION = 1000;
const MAX_HISTORY = 6;
const MAX_HISTORY_TEXT = 2000;
const DEFAULT_MESSAGE_LIMIT = 20;
const MAX_MESSAGE_LIMIT = 50;

/** One request in flight per user (contract: second one is `429 busy`). */
const inFlight = new Set<string>();

interface CoachBody {
  question?: unknown;
  history?: unknown;
}

interface CoachMessageRow {
  id: string;
  kind: string;
  question: string | null;
  answer: string | null;
  error: string | null;
  created_at: Date;
}

function parseHistory(value: unknown): CoachHistoryTurn[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_HISTORY) {
    throw new HttpError(400, "bad_request");
  }
  const history: CoachHistoryTurn[] = [];
  for (const turn of value) {
    if (typeof turn !== "object" || turn === null) throw new HttpError(400, "bad_request");
    const { role, text } = turn as { role?: unknown; text?: unknown };
    if (
      (role !== "user" && role !== "coach") ||
      typeof text !== "string" ||
      text.length > MAX_HISTORY_TEXT
    ) {
      throw new HttpError(400, "bad_request");
    }
    history.push({ role, text });
  }
  return history;
}

async function weightUnitFor(app: App, userId: string): Promise<string> {
  const { rows } = await app.api.query<{ weight_unit: string }>(
    `SELECT weight_unit FROM profiles
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY updated_at DESC LIMIT 1`,
    [userId],
  );
  return rows[0]?.weight_unit === "kg" ? "kg" : "lbs";
}

async function questionsToday(app: App, userId: string): Promise<number> {
  const { rows } = await app.api.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
       FROM coach_messages
      WHERE user_id = $1 AND kind = 'question'
        AND created_at >= date_trunc('day', NOW() AT TIME ZONE $2::text) AT TIME ZONE $2::text`,
    [userId, app.config.timezone],
  );
  return Number(rows[0]?.count ?? 0);
}

/** The n8n coach workflow: POST the payload, read the answer back. */
async function askWebhook(
  app: App,
  payload: Record<string, unknown>,
): Promise<string> {
  const url = app.config.n8nCoachWebhookUrl;
  if (!url) throw new HttpError(503, "coach_unavailable");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COACH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(app.config.n8nWebhookSecret
          ? { "x-webhook-secret": app.config.n8nWebhookSecret }
          : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) throw new HttpError(504, "coach_timeout");
    console.error("[coach] webhook unreachable:", error instanceof Error ? error.message : error);
    throw new HttpError(503, "coach_unavailable");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    console.error(`[coach] webhook answered ${response.status}`);
    throw new HttpError(502, "coach_failed");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new HttpError(502, "coach_failed");
  }

  const answer = extractAnswer(body);
  if (!answer) throw new HttpError(502, "coach_failed");
  return stripMarkdown(answer);
}

async function saveMessage(
  app: App,
  input: {
    userId: string;
    kind: "question" | "daily";
    question: string;
    answer: string | null;
    error: string | null;
  },
): Promise<{ id: string; createdAt: string }> {
  const id = randomUUID();
  const { rows } = await app.api.query<{ created_at: Date }>(
    `INSERT INTO coach_messages (id, user_id, kind, question, answer, error)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING created_at`,
    [id, input.userId, input.kind, input.question, input.answer, input.error],
  );
  return {
    id,
    createdAt: new Date(rows[0]?.created_at ?? new Date()).toISOString(),
  };
}

export async function handleCoach(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const body = (await readJson(req)) as CoachBody | undefined;
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (question.length < 1 || question.length > MAX_QUESTION) {
    throw new HttpError(400, "bad_request");
  }
  const history = parseHistory(body?.history);

  if (inFlight.has(auth.user.id)) throw new HttpError(429, "busy");
  inFlight.add(auth.user.id);

  try {
    if ((await questionsToday(app, auth.user.id)) >= app.config.coachDailyLimit) {
      throw new HttpError(429, "daily_limit");
    }

    const payload = buildCoachPayload({
      sessionToken: auth.token,
      userId: auth.user.id,
      displayName: auth.user.displayName,
      today: todayInTimeZone(app.config.timezone),
      weightUnit: await weightUnitFor(app, auth.user.id),
      question,
      history,
      kind: "question",
    });

    let answer: string;
    try {
      answer = await askWebhook(app, payload);
    } catch (error) {
      // Keep a failed attempt in the history so the app can show it, then
      // surface the contract's error unchanged.
      const code = error instanceof HttpError ? error.code : "coach_failed";
      await saveMessage(app, {
        userId: auth.user.id,
        kind: "question",
        question,
        answer: null,
        error: code,
      }).catch(() => undefined);
      throw error;
    }

    const saved = await saveMessage(app, {
      userId: auth.user.id,
      kind: "question",
      question,
      answer,
      error: null,
    });

    sendJson(req, res, 200, { id: saved.id, answer, createdAt: saved.createdAt });
  } finally {
    inFlight.delete(auth.user.id);
  }
}

export async function handleCoachMessages(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const requested = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
  const limit = Math.min(
    MAX_MESSAGE_LIMIT,
    Math.max(1, Number.isFinite(requested) ? requested : DEFAULT_MESSAGE_LIMIT),
  );

  const { rows } = await app.api.query<CoachMessageRow>(
    `SELECT id, kind, question, answer, error, created_at
       FROM coach_messages
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT $2`,
    [auth.user.id, limit],
  );

  sendJson(
    req,
    res,
    200,
    rows.map((row) => ({
      id: row.id,
      kind: row.kind === "daily" ? "daily" : "question",
      question: row.question ?? "",
      answer: row.answer,
      error: row.error,
      createdAt: new Date(row.created_at).toISOString(),
    })),
  );
}

/**
 * `POST /internal/daily-summary/run` — the morning check-in trigger.
 *
 * Called by cron or n8n with `X-Internal-Secret` (or a bearer token). One daily
 * message per user per day is generated through the same coach webhook; users
 * who already have one today are skipped, so a double cron run is harmless.
 */
export async function handleDailySummary(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const provided =
    (typeof req.headers["x-internal-secret"] === "string"
      ? req.headers["x-internal-secret"]
      : "") ||
    (String(req.headers.authorization ?? "").startsWith("Bearer ")
      ? String(req.headers.authorization).slice("Bearer ".length).trim()
      : "");

  if (!app.config.internalSecret || !secretEquals(provided, app.config.internalSecret)) {
    throw new HttpError(401, "unauthorized");
  }
  if (!app.config.n8nCoachWebhookUrl) throw new HttpError(503, "coach_unavailable");

  const { rows: users } = await app.api.query<{ id: string; display_name: string }>(
    "SELECT id, display_name FROM users ORDER BY created_at",
  );

  let created = 0;
  let skipped = 0;
  const failed: string[] = [];

  for (const user of users) {
    const { rows: existing } = await app.api.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
         FROM coach_messages
        WHERE user_id = $1 AND kind = 'daily'
          AND created_at >= date_trunc('day', NOW() AT TIME ZONE $2) AT TIME ZONE $2`,
      [user.id, app.config.timezone],
    );
    if (Number(existing[0]?.count ?? 0) > 0) {
      skipped += 1;
      continue;
    }

    const question = "Morning check-in";
    const payload = buildCoachPayload({
      sessionToken: null,
      userId: user.id,
      displayName: user.display_name,
      today: todayInTimeZone(app.config.timezone),
      weightUnit: await weightUnitFor(app, user.id),
      question,
      history: [],
      kind: "daily",
    });

    try {
      const answer = await askWebhook(app, payload);
      await saveMessage(app, {
        userId: user.id,
        kind: "daily",
        question,
        answer,
        error: null,
      });
      created += 1;
    } catch (error) {
      const code = error instanceof HttpError ? error.code : "coach_failed";
      failed.push(`${user.display_name}: ${code}`);
      await saveMessage(app, {
        userId: user.id,
        kind: "daily",
        question,
        answer: null,
        error: code,
      }).catch(() => undefined);
    }
  }

  sendJson(req, res, 200, { created, skipped, failed });
}

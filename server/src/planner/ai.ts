import type { PlanningContext, PlanRequest } from "./types.ts";

/** The n8n planner workflow contract. */

export class PlannerAiError extends Error {
  /** True only when a retry can help (response body parsed as garbage). */
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "PlannerAiError";
    this.retryable = retryable;
  }
}

/** The context sent to the AI workflow: no full history (payload stays small). */
export function contextForAi(context: PlanningContext): Record<string, unknown> {
  const { history: _history, ...rest } = context;
  return rest;
}

export function buildPlannerPayload(input: {
  sessionToken: string;
  displayName: string;
  today: string;
  weightUnit: "lb" | "kg";
  request: PlanRequest;
  context: PlanningContext;
}): Record<string, unknown> {
  return {
    sessionToken: input.sessionToken,
    displayName: input.displayName,
    today: input.today,
    weightUnit: input.weightUnit,
    request: input.request,
    context: contextForAi(input.context),
  };
}

/** Remove a leading/trailing ```json fence from a string. */
export function stripCodeFence(value: string): string {
  let text = value.trim();
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "");
    text = text.replace(/\s*```$/, "");
  }
  return text.trim();
}

function tryParseString(value: unknown): { ok: true; value: unknown } | { ok: false } {
  if (typeof value !== "string") return { ok: true, value };
  const cleaned = stripCodeFence(value);
  if (!cleaned) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(cleaned) as unknown };
  } catch {
    return { ok: false };
  }
}

function unwrap(value: unknown, depth = 0): unknown {
  if (depth > 4) return value;
  if (typeof value === "string") {
    const parsed = tryParseString(value);
    return parsed.ok ? unwrap(parsed.value, depth + 1) : value;
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? unwrap(value[0], depth + 1) : value;
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if ("plan" in record) return unwrap(record.plan, depth + 1);
    return record;
  }
  return value;
}

/**
 * Tolerant parse of the workflow response:
 * `{ plan: AiPlanDraft }`, a top-level draft with `blocks`, or a string with a
 * JSON code fence.
 */
export function parseAiPlanDraft(
  body: unknown,
): { ok: true; draft: unknown } | { ok: false; reason: string } {
  const candidate = unwrap(body);
  const parsed = tryParseString(candidate);
  if (!parsed.ok) return { ok: false, reason: "invalid_json" };
  if (typeof parsed.value !== "object" || parsed.value === null || Array.isArray(parsed.value)) {
    return { ok: false, reason: "not_an_object" };
  }
  const draft = unwrap(parsed.value);
  if (typeof draft !== "object" || draft === null || Array.isArray(draft)) {
    return { ok: false, reason: "not_an_object" };
  }
  if (!Array.isArray((draft as Record<string, unknown>).blocks)) {
    return { ok: false, reason: "missing_blocks" };
  }
  return { ok: true, draft };
}

export interface PlannerWebhookOptions {
  url: string | null;
  secret: string;
  timeoutMs: number;
}

/** POST the payload to the n8n planner workflow. */
export async function callPlannerWebhook(
  options: PlannerWebhookOptions,
  payload: unknown,
): Promise<unknown> {
  if (!options.url) {
    throw new PlannerAiError("N8N_PLANNER_WEBHOOK_URL is not set", false);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  let response: Response;
  try {
    response = await fetch(options.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(options.secret ? { "x-webhook-secret": options.secret } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new PlannerAiError("planner webhook timed out", false);
    }
    console.error(
      "[planner] webhook unreachable:",
      error instanceof Error ? error.message : error,
    );
    throw new PlannerAiError("planner webhook unreachable", false);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    console.error(`[planner] webhook answered ${response.status}`);
    throw new PlannerAiError(`planner webhook answered ${response.status}`, false);
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw new PlannerAiError("planner webhook returned invalid JSON", true);
  }
}

/** Contract §2.5 coach request/response shapes, kept pure for tests. */

export interface CoachHistoryTurn {
  readonly role: "user" | "coach";
  readonly text: string;
}

export interface CoachPayloadInput {
  readonly sessionToken: string | null;
  readonly userId: string;
  readonly displayName: string;
  /** `YYYY-MM-DD` in `APP_TIMEZONE`. */
  readonly today: string;
  readonly weightUnit: string;
  readonly question: string;
  readonly history: readonly CoachHistoryTurn[];
  /** `question` for a user prompt, `daily` for the morning check-in. */
  readonly kind?: "question" | "daily";
}

export function buildCoachPayload(input: CoachPayloadInput): Record<string, unknown> {
  return {
    sessionToken: input.sessionToken,
    userId: input.userId,
    displayName: input.displayName,
    today: input.today,
    weightUnit: input.weightUnit,
    question: input.question,
    history: input.history,
    kind: input.kind ?? "question",
  };
}

const ANSWER_KEYS = ["answer", "text", "output", "message", "response", "content"] as const;
const CONTAINER_KEYS = ["json", "data", "body"] as const;

/**
 * n8n workflows wrap their output differently (`{answer}`, `[{answer}]`, an
 * `output` string, a nested `json` object). Take the first non-empty string
 * under a known key, at most a few levels deep.
 */
export function extractAnswer(body: unknown, depth = 0): string | null {
  if (depth > 4) return null;

  if (typeof body === "string") {
    const trimmed = body.trim();
    return trimmed === "" ? null : trimmed;
  }

  if (Array.isArray(body)) {
    for (const item of body) {
      const found = extractAnswer(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (typeof body === "object" && body !== null) {
    const record = body as Record<string, unknown>;
    for (const key of ANSWER_KEYS) {
      const value = record[key];
      if (typeof value === "string" && value.trim() !== "") return value.trim();
    }
    for (const key of CONTAINER_KEYS) {
      const value = record[key];
      if (typeof value === "object" && value !== null) {
        const found = extractAnswer(value, depth + 1);
        if (found) return found;
      }
    }
  }

  return null;
}

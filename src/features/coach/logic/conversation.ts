/**
 * Phase 5: the Coach screen's pure helpers and its copy.
 *
 * Every sentence the screen can show lives here, so the states are reviewable in
 * one place and a test can assert them without rendering. Nothing here touches
 * Dexie, `fetch` or React.
 */
import {
  COACH_MAX_HISTORY,
  COACH_MAX_HISTORY_TEXT,
  type CoachMessage,
  type CoachTurn,
} from "@/lib/sync/apiTypes";
import type { ApiErrorKind } from "@/lib/sync/serverClient";

/** §5: the pre-ask sync gets this long, then the question goes anyway. */
export const COACH_SYNC_WAIT_MS = 10_000;

/** Local mode, or signed out: there is nothing to ask. */
export const NOT_CONNECTED_MESSAGE =
  "Connect to your home server in Settings → Data Management to use Coach.";

/** The answer can take up to ~90 s, so the wait is explained rather than silent. */
export const THINKING_MESSAGE = "Coach is thinking… this can take up to a minute.";

/** The footer note (§5). */
export const COACH_FOOTNOTE =
  "Coach uses your workout data and Google Gemini. Not medical advice.";

/** One Q&A from this session, oldest first. */
export interface SessionTurn {
  question: string;
  answer: string;
}

/** One row of the conversation list. */
export interface ConversationEntry {
  id: string;
  question: string;
  answer: string | null;
}

/** The newest `kind: "daily"` check-in, or null when the server sent none. */
export function newestDaily(messages: readonly CoachMessage[]): CoachMessage | null {
  // `GET /api/v1/coach/messages` is newest first, so the first daily is the newest.
  return messages.find((message) => message.kind === "daily") ?? null;
}

/**
 * The last turns of this session as `POST /api/v1/coach` history.
 *
 * The contract allows six turns of at most 2000 characters each, so the last
 * three Q&As are sent and long text is trimmed — trimming keeps the question
 * the user was asked to send instead of failing it as `bad_request`.
 */
export function buildHistory(turns: readonly SessionTurn[]): CoachTurn[] {
  const pairs = Math.floor(COACH_MAX_HISTORY / 2);
  return turns
    .slice(-pairs)
    .flatMap(
      (turn): CoachTurn[] => [
        { role: "user", text: turn.question.slice(0, COACH_MAX_HISTORY_TEXT) },
        { role: "coach", text: turn.answer.slice(0, COACH_MAX_HISTORY_TEXT) },
      ],
    );
}

/**
 * The conversation list: the server's recent questions plus this session's
 * Q&As, oldest to newest (§5).
 *
 * The route fetches the server list once per mount, and asking never refetches,
 * so a question is never listed twice.
 */
export function buildConversation(
  messages: readonly CoachMessage[],
  turns: readonly SessionTurn[],
): ConversationEntry[] {
  const fromServer = messages
    .filter((message) => message.kind === "question")
    .slice()
    // The server returns newest first; the list reads oldest first.
    .reverse()
    .map((message) => ({
      id: message.id,
      question: message.question,
      answer: message.answer,
    }));

  const fromSession = turns.map((turn, index) => ({
    id: `session-${index}`,
    question: turn.question,
    answer: turn.answer,
  }));

  return [...fromServer, ...fromSession];
}

/**
 * The brief's message for a failed ask.
 *
 * `unauthorized` never reaches here: the screen shows the connect state for it,
 * as the Phase 3 rule requires.
 */
export function stopMessage(kind: ApiErrorKind): string {
  switch (kind) {
    case "offline":
      return "Coach needs an internet connection. Your workouts still save offline.";
    case "busy":
      return "Still working on your last question.";
    case "daily_limit":
      return "You've hit today's coach limit. Try again tomorrow.";
    default:
      // coach_unavailable / coach_timeout / coach_failed / server / timeout,
      // plus the kinds the brief does not name (rate_limited, not_found,
      // bad_request): the home server or the AI service is not answering.
      return "Coach is unavailable right now (home server or AI service). Try again later.";
  }
}

/**
 * Wait up to `waitMs` for the pre-ask sync, then ask anyway (§5).
 *
 * A sync that never finishes must not block the question, and a sync that fails
 * is not the ask's problem, so a rejection is ignored here and surfaces through
 * the ask's own error instead.
 */
export async function syncWithin(
  syncNow: () => Promise<void>,
  waitMs: number = COACH_SYNC_WAIT_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });

  try {
    await Promise.race([syncNow().catch(() => undefined), deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

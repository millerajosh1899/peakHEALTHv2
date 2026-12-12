/**
 * Phase 5: the Coach screen's pure helpers and its copy.
 *
 * Every sentence the screen can show lives here, so the states are reviewable in
 * one place and a test can assert them without rendering. Nothing here touches
 * Dexie, `fetch` or React.
 */
import { calendarDaysBetween } from "@/lib/dates";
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
  "Connect your home server in Settings, under Data management, to use Coach";

/** The answer can take up to ~90 s, so the wait is explained rather than silent. */
export const THINKING_MESSAGE =
  "Reading your training data. This can take up to a minute.";

/** The footer note (§5). */
export const COACH_FOOTNOTE =
  "Coach uses your workout data and Google Gemini. Not medical advice.";

/**
 * The welcome state's starter chips (§5).
 *
 * Each one is a full question the coach can answer from the synced tables, so a
 * tap is a complete request rather than a template the user has to finish.
 */
export const STARTER_PROMPTS = [
  "Review my last 14 days of training volume",
  "How are my main lifts progressing?",
  "Where am I showing fatigue or plateaus?",
  "Suggest focus points for my next workout",
] as const;

/** The four date buckets the history drawer groups by, newest first. */
export type HistoryGroupLabel = "Today" | "Yesterday" | "Last 7 days" | "Older";

const GROUP_ORDER: readonly HistoryGroupLabel[] = [
  "Today",
  "Yesterday",
  "Last 7 days",
  "Older",
];

/** One Q&A from this session, oldest first. */
export interface SessionTurn {
  /** The server's message id when known; a local id otherwise. */
  id?: string;
  question: string;
  answer: string;
  /** The server's `createdAt` for the answer, when it sent one. */
  createdAt?: string;
}

/** One row the screen can render: a past question and its answer. */
export interface ConversationItem {
  id: string;
  question: string;
  answer: string | null;
  createdAt: string;
}

/** One labelled section of the history drawer. */
export interface HistoryGroup {
  label: HistoryGroupLabel;
  items: ConversationItem[];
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
 * Everything the History drawer lists: this session's Q&As first (they are the
 * newest), then the server's feed, which already arrives newest first.
 *
 * The main view never renders this list — it shows only the active session — so
 * the drawer is the single place past conversations live.
 */
export function historyItems(
  messages: readonly CoachMessage[],
  turns: readonly SessionTurn[],
): ConversationItem[] {
  const fromSession: ConversationItem[] = [...turns].reverse().map((turn, index) => ({
    id: turn.id ?? `session-${turns.length - index}`,
    question: turn.question,
    answer: turn.answer,
    createdAt: turn.createdAt ?? "",
  }));

  // P0.5: the daily check-in is gone. The server still returns `kind: "daily"`
  // rows until Josh removes them, so they are dropped here rather than shown.
  const fromServer: ConversationItem[] = messages
    .filter((message) => message.kind === "question")
    .map((message) => ({
      id: message.id,
      question: message.question,
      answer: message.answer,
      createdAt: message.createdAt,
    }));

  return [...fromSession, ...fromServer];
}

/**
 * Split the feed into Today / Yesterday / Last 7 days / Older.
 *
 * Days are local calendar days (`calendarDaysBetween`), so a message at 11 pm
 * and one at 1 am land in different buckets even across a UTC midnight. A
 * missing or unparsable timestamp falls into "Older" rather than vanishing.
 */
export function groupHistory(
  items: readonly ConversationItem[],
  now: Date = new Date(),
): HistoryGroup[] {
  const buckets = new Map<HistoryGroupLabel, ConversationItem[]>(
    GROUP_ORDER.map((label) => [label, []]),
  );

  for (const item of items) {
    const time = new Date(item.createdAt).getTime();
    const days = Number.isNaN(time)
      ? Number.POSITIVE_INFINITY
      : calendarDaysBetween(new Date(time), now);

    const label: HistoryGroupLabel =
      days <= 0
        ? "Today"
        : days === 1
          ? "Yesterday"
          : days < 7
            ? "Last 7 days"
            : "Older";

    buckets.get(label)?.push(item);
  }

  return GROUP_ORDER.filter((label) => (buckets.get(label)?.length ?? 0) > 0).map(
    (label) => ({ label, items: buckets.get(label) ?? [] }),
  );
}

/** A one-line snippet for a drawer row, or null when the message is empty. */
export function itemPreview(item: ConversationItem): string | null {
  const text = (item.answer ?? "").replace(/\s+/g, " ").trim();
  return text.length > 0 ? text : null;
}

/**
 * A past question, shaped like a turn so the next ask carries it as context.
 * A message with no answer is not context yet, so it returns null.
 */
export function toSessionTurn(item: ConversationItem): SessionTurn | null {
  if (item.answer === null) return null;
  return {
    id: item.id,
    question: item.question,
    answer: item.answer,
    createdAt: item.createdAt,
  };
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

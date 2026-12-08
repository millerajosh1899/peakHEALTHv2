"use client";

import { Check, Copy, Sparkles } from "lucide-react";
import { useState } from "react";
import { formatTimeOfDay } from "@/lib/dates";
import type { ConversationItem, SessionTurn } from "../logic/conversation";
import { CoachMarkdown } from "./CoachMarkdown";
import { DailyCheckInCard } from "./DailyCheckInCard";

/** "6:42 PM", or null when a local turn has no server timestamp yet. */
function timeLabel(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : formatTimeOfDay(date);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // A blocked clipboard is not worth an error; the answer is still on screen.
  }
  return false;
}

/** The copy affordance on a coach card, with its short "Copied" confirmation. */
function CopyAnswer({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      aria-label="Copy answer"
      onClick={() => {
        void copyText(text).then((ok) => {
          if (!ok) return;
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        });
      }}
      className="flex h-9 items-center gap-1 rounded-card px-2 text-[11px] font-medium text-muted hover:bg-raised hover:text-fg active:bg-raised"
    >
      {copied ? (
        <Check aria-hidden className="h-3.5 w-3.5 text-success" />
      ) : (
        <Copy aria-hidden className="h-3.5 w-3.5" />
      )}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

/**
 * The user's side: a tinted bubble, right-aligned, with a squared-off corner on
 * the author's side. Deliberately unlike the coach card so a glance tells whose
 * turn it is.
 */
function UserMessage({ text, createdAt }: { text: string; createdAt?: string }) {
  const time = timeLabel(createdAt);
  return (
    <div className="ml-auto w-fit max-w-[90%] rounded-card rounded-br-md border border-accent/30 bg-accent-soft px-4 py-3 sm:max-w-[80%]">
      <p className="flex items-baseline justify-end gap-3 text-[11px] font-semibold uppercase tracking-wider text-accent">
        <span>You</span>
        {time && (
          <span className="tnum font-mono normal-case tracking-normal text-muted">
            {time}
          </span>
        )}
      </p>
      <p className="mt-1.5 max-w-prose whitespace-pre-wrap text-sm font-medium text-fg">
        {text}
      </p>
    </div>
  );
}

function CoachReply({ text, createdAt }: { text: string; createdAt?: string }) {
  const time = timeLabel(createdAt);
  return (
    <div className="card-edge rounded-card rounded-bl-md border border-hairline border-l-2 border-l-accent/70 bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-accent">
          <Sparkles aria-hidden className="h-3.5 w-3.5" />
          Coach
        </p>
        <div className="flex items-center gap-2">
          {time && (
            <span className="tnum font-mono text-[11px] text-muted">{time}</span>
          )}
          <CopyAnswer text={text} />
        </div>
      </div>
      <div className="mt-2">
        <CoachMarkdown text={text} />
      </div>
    </div>
  );
}

function MessagePair({
  id,
  question,
  answer,
  createdAt,
}: {
  id: string;
  question: string;
  answer: string | null;
  createdAt?: string;
}) {
  return (
    <li data-message={id} className="space-y-2">
      <UserMessage text={question} createdAt={createdAt} />
      {answer !== null && answer.length > 0 && (
        <CoachReply text={answer} createdAt={createdAt} />
      )}
    </li>
  );
}

/**
 * The active conversation: the item loaded from History, if any, then this
 * session's Q&As oldest first, then the pending answer.
 *
 * Past conversations are deliberately not rendered here — they live in the
 * History drawer.
 */
export function CoachThread({
  loaded,
  turns,
  pending = null,
}: {
  loaded: ConversationItem | null;
  turns: SessionTurn[];
  /** A question on its way to the server, shown before the answer exists. */
  pending?: string | null;
}) {
  const hasPairs = loaded?.kind === "question" || turns.length > 0 || pending !== null;

  return (
    <div className="space-y-4">
      {loaded?.kind === "daily" && <DailyCheckInCard item={loaded} />}

      {hasPairs && (
        <ol className="space-y-4">
          {loaded?.kind === "question" && (
            <MessagePair
              id={loaded.id}
              question={loaded.question}
              answer={loaded.answer}
              createdAt={loaded.createdAt}
            />
          )}
          {turns.map((turn, index) => (
            <MessagePair
              key={turn.id ?? `turn-${index}`}
              id={turn.id ?? `turn-${index}`}
              question={turn.question}
              answer={turn.answer}
              createdAt={turn.createdAt}
            />
          ))}
          {pending !== null && (
            <li data-message="pending">
              <UserMessage text={pending} />
            </li>
          )}
        </ol>
      )}
    </div>
  );
}

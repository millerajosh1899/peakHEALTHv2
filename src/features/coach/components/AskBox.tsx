"use client";

import { ArrowRight, Send } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { COACH_MAX_QUESTION } from "@/lib/sync/apiTypes";
import type { ApiErrorKind } from "@/lib/sync/serverClient";
import { stopMessage } from "../logic/conversation";

/**
 * §5: the composer, pinned to the bottom of the viewport while the conversation
 * scrolls behind it.
 *
 * Enter sends, Shift+Enter adds a line, and the box grows with the draft up to
 * a few lines before it scrolls. `.dock-above-nav` keeps it clear of the mobile
 * bottom bar (AppShell publishes `--bottom-nav`).
 *
 * v5: a solid surface with a hairline above it instead of a blurred band, and
 * the composer column matches the thread's reading measure.
 */
export function AskBox({
  value,
  waiting,
  error,
  notice = null,
  suggestion = null,
  onChange,
  onSend,
}: {
  value: string;
  waiting: boolean;
  /** The failed ask's kind, or null; `unauthorized` is handled by the screen. */
  error: ApiErrorKind | null;
  /** One line above the composer, e.g. the Planner holding the AI lock. */
  notice?: string | null;
  /** P5.3: a chip above the composer; picking it never sends the question. */
  suggestion?: { label: string; onPick: () => void } | null;
  onChange: (value: string) => void;
  onSend: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const disabled = value.trim().length === 0 || waiting;

  // Close the keyboard and drop focus on send: the question has moved into the
  // conversation, so leaving the box open reads as "nothing happened yet".
  const submit = () => {
    ref.current?.blur();
    onSend();
  };

  // Auto-expand with the draft, capped so the composer never eats the screen.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [value]);

  return (
    <div className="dock-above-nav sticky z-30 border-t border-hairline bg-bg px-5 pb-3 pt-3 md:px-8">
      <div className="mx-auto w-full max-w-[760px] space-y-2">
        {suggestion && (
          <button
            type="button"
            onClick={suggestion.onPick}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-hairline bg-raised px-3 text-xs font-medium text-fg transition-colors duration-[120ms] ease-out-soft hover:border-accent/40"
          >
            <ArrowRight aria-hidden className="h-3.5 w-3.5 text-muted" strokeWidth={1.5} />
            {suggestion.label}
          </button>
        )}
        {notice && <p className="text-xs text-muted">{notice}</p>}
        <label htmlFor="coach-question" className="sr-only">
          Question
        </label>
        <div className="flex items-end gap-2 rounded-card border border-hairline bg-card p-1.5 focus-within:border-accent/40">
          <Textarea
            ref={ref}
            id="coach-question"
            rows={1}
            maxLength={COACH_MAX_QUESTION}
            value={value}
            placeholder="Ask about your training"
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                if (!disabled) submit();
              }
            }}
            className="min-h-11 resize-none rounded-control border-0 bg-transparent px-2.5 py-2 focus:outline-none"
          />
          <Button
            type="button"
            size="icon"
            aria-label="Send"
            disabled={disabled}
            onClick={submit}
            className="h-11 w-11 shrink-0"
          >
            <Send aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.5} />
          </Button>
        </div>

        <div className="flex items-center justify-between gap-3 text-[11px] text-muted">
          <span className="hidden sm:inline">
            Enter to send · Shift+Enter for a new line
          </span>
          <span className="tnum ml-auto font-mono">
            {value.length}/{COACH_MAX_QUESTION}
          </span>
        </div>

        {error && (
          <p role="alert" className="text-xs text-danger">
            {stopMessage(error)}
          </p>
        )}
      </div>
    </div>
  );
}

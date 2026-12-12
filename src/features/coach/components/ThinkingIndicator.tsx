import { THINKING_MESSAGE } from "../logic/conversation";

/**
 * §5: the coach queries the database through MCP tools and can take several
 * seconds, so the wait is shown as a live status rather than decoration.
 *
 * v5: a still ring that turns while the request runs, and the sentence itself.
 * No bouncing dots. The sentence is the accessible text, and
 * `prefers-reduced-motion` stops the turn through `globals.css`.
 */
export function ThinkingIndicator() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-card border border-hairline bg-card px-4 py-3"
    >
      <span
        aria-hidden
        className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-[1.5px] border-hairline border-t-accent"
      />
      <p className="text-sm text-muted">{THINKING_MESSAGE}</p>
    </div>
  );
}

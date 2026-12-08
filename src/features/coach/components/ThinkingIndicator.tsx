import { THINKING_MESSAGE } from "../logic/conversation";

/**
 * §5: the coach queries the database through MCP tools and can take several
 * seconds, so the wait is shown as a live status rather than a spinner.
 *
 * The dots are decorative; the sentence is the accessible text, and
 * `prefers-reduced-motion` stops the animation through `globals.css`.
 */
export function ThinkingIndicator() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-card border border-hairline bg-card px-4 py-3"
    >
      <span aria-hidden className="flex items-center gap-1">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent"
            style={{ animationDelay: `${index * 150}ms` }}
          />
        ))}
      </span>
      <p className="text-sm text-muted">{THINKING_MESSAGE}</p>
    </div>
  );
}

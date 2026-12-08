import { Sparkles } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { STARTER_PROMPTS } from "../logic/conversation";

/**
 * §5: the empty active session — a short welcome and four starter questions.
 *
 * Picking one sends it immediately: the chips are complete questions, not
 * templates, so there is nothing left to type.
 */
export function WelcomeState({
  onPick,
  disabled = false,
}: {
  onPick: (prompt: string) => void;
  disabled?: boolean;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-accent-soft text-accent"
        >
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold">What should we work on?</p>
          <p className="mt-1 max-w-prose text-sm text-muted">
            Your coach reads your logged sets, so ask about volume, progression,
            or what to hit next.
          </p>
        </div>
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {STARTER_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(prompt)}
              className="h-full w-full rounded-card border border-hairline bg-raised px-3 py-3 text-left text-sm font-medium hover:border-accent/40 hover:bg-card active:bg-card disabled:opacity-50"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

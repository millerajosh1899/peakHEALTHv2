import { MessageCircle } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { STARTER_PROMPTS } from "../logic/conversation";

/**
 * §5: the empty active session — one plain sentence about what the Coach does,
 * and four starter questions.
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
    <Card className="p-5 md:p-6">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-raised text-muted"
        >
          <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.5} />
        </span>
        <div className="min-w-0">
          <p className="text-base font-medium">What should we work on?</p>
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted">
            Your coach reads every set you have logged, on your own server, and answers
            about volume, progression and what to hit next.
          </p>
        </div>
      </div>

      <ul className="mt-5 grid gap-2 sm:grid-cols-2">
        {STARTER_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(prompt)}
              className="h-full w-full rounded-control border border-hairline bg-card px-3 py-3 text-left text-sm transition-colors duration-[120ms] ease-out-soft hover:bg-raised active:bg-raised disabled:opacity-50"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

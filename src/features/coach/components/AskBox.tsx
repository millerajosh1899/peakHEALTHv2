import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { COACH_MAX_QUESTION } from "@/lib/sync/apiTypes";
import type { ApiErrorKind } from "@/lib/sync/serverClient";
import { stopMessage } from "../logic/conversation";

/**
 * §5 Phase 5: the multiline question box, its counter and the Ask button.
 *
 * The box keeps its text while an error is showing (the parent never clears it
 * on failure), and Ask is disabled while the box is empty or an answer is on
 * its way.
 */
export function AskBox({
  value,
  waiting,
  error,
  onChange,
  onAsk,
}: {
  value: string;
  waiting: boolean;
  /** The failed ask's kind, or null; `unauthorized` is handled by the screen. */
  error: ApiErrorKind | null;
  onChange: (value: string) => void;
  onAsk: () => void;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor="coach-question" className="block text-xs font-medium text-muted">
        Question
      </label>
      <Textarea
        id="coach-question"
        maxLength={COACH_MAX_QUESTION}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />

      <div className="flex items-center justify-between gap-3">
        <p className="tnum font-mono text-xs text-muted">
          {value.length}/{COACH_MAX_QUESTION}
        </p>
        <Button disabled={value.trim().length === 0 || waiting} onClick={onAsk}>
          Ask
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-danger">
          {stopMessage(error)}
        </p>
      )}
    </div>
  );
}

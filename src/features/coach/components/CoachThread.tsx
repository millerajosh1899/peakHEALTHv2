import { THINKING_MESSAGE, type ConversationEntry } from "../logic/conversation";

/**
 * §5 Phase 5: the conversation — oldest first, then the pending answer.
 *
 * Answers are the server's plain text, so they are rendered as text with
 * `whitespace-pre-wrap`; nothing here renders markdown.
 */
export function CoachThread({
  entries,
  waiting,
}: {
  entries: ConversationEntry[];
  /** True while `POST /api/v1/coach` is in flight. */
  waiting: boolean;
}) {
  return (
    <div className="space-y-3">
      {entries.length > 0 && (
        <ol className="space-y-3">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="rounded-card border border-hairline bg-card p-4"
            >
              <p className="whitespace-pre-wrap text-sm font-medium">{entry.question}</p>
              {entry.answer && (
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{entry.answer}</p>
              )}
            </li>
          ))}
        </ol>
      )}

      {waiting && (
        <p role="status" className="text-sm text-muted">
          {THINKING_MESSAGE}
        </p>
      )}
    </div>
  );
}

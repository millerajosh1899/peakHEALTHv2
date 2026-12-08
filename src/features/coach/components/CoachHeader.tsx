import { History, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * §5: the Coach identity bar — who is answering, whether the home server is
 * reachable, and the two session actions.
 */
export function CoachHeader({
  connected,
  busy = false,
  historyCount,
  onNewChat,
  onOpenHistory,
}: {
  connected: boolean;
  /** True while an answer is on its way; starting a new chat would orphan it. */
  busy?: boolean;
  historyCount: number;
  onNewChat: () => void;
  onOpenHistory: () => void;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card text-accent-fg [background-image:var(--accent-gradient)] shadow-card"
        >
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">Coach</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span
              aria-hidden
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                connected ? "bg-success" : "bg-muted",
              )}
            />
            {connected
              ? "Connected to your home server"
              : "Offline — connect in Settings"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onNewChat}
          disabled={!connected || busy}
        >
          <Plus aria-hidden className="h-4 w-4" />
          New chat
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onOpenHistory}
          disabled={!connected}
        >
          <History aria-hidden className="h-4 w-4" />
          History
          {historyCount > 0 && (
            <span className="tnum rounded-full bg-accent-soft px-1.5 text-[11px] font-semibold text-accent">
              {historyCount}
            </span>
          )}
        </Button>
      </div>
    </header>
  );
}

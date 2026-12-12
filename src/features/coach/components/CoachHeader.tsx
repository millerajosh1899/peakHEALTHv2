import { History, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * §5: the Coach identity bar — who is answering, whether the home server is
 * reachable, and the two session actions.
 *
 * v5: a flat mark on the raised surface, a 20px title, and the count as quiet
 * mono text. No gradient tile, no glow, no uppercase label.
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
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-raised text-muted"
        >
          <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.5} />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-medium leading-tight">Coach</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span
              aria-hidden
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                connected ? "bg-accent" : "bg-muted",
              )}
            />
            {connected ? "Connected to your home server" : "Not connected to a server"}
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
          <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          New chat
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onOpenHistory}
          disabled={!connected}
        >
          <History aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          History
          {historyCount > 0 && (
            <span className="tnum font-mono text-xs text-muted">{historyCount}</span>
          )}
        </Button>
      </div>
    </header>
  );
}

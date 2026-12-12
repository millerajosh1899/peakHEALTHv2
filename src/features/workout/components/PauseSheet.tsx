"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet, SheetContent } from "@/components/ui/Sheet";

/**
 * §7.3 Pause modal: continue, finish, or discard.
 *
 *  - **Continue**: adds `now − paused_at` to `paused_total_seconds`, clears
 *    `paused_at`, sets `status='active'`.
 *  - **Finish & Save**: sets `ended_at` and `duration_seconds = elapsed`, sets
 *    `status='completed'`, rebuilds PRs, then goes to the summary.
 *  - **Discard**: deletes the workout and its logged sets, then returns home.
 */
export function PauseSheet({
  open,
  onOpenChange,
  onContinue,
  onFinish,
  onDiscard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onContinue: () => Promise<unknown>;
  onFinish: () => Promise<unknown>;
  onDiscard: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Workout paused"
        description="The timer is frozen. Your logged sets are already saved."
      >
        <div className="space-y-3">
          <Button
            className="w-full"
            size="lg"
            disabled={busy}
            onClick={() => void run(onContinue)}
          >
            Continue workout
          </Button>
          <Button
            className="w-full"
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() => void run(onFinish)}
          >
            Finish &amp; save
          </Button>

          {confirming ? (
            <div className="space-y-2 rounded-control border border-danger/50 p-3">
              <p className="text-xs text-danger">
                Discard this workout? Your logged sets will be deleted and nothing will be saved.
              </p>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  className="flex-1"
                  disabled={busy}
                  onClick={() => void run(onDiscard)}
                >
                  Yes, discard
                </Button>
                <Button
                  variant="ghost"
                  className="flex-1"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              className="w-full text-danger"
              size="lg"
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              Discard workout
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

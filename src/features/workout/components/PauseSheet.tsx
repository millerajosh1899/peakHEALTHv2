"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet, SheetContent } from "@/components/ui/Sheet";

/**
 * §7.3 Pause modal: two choices.
 *
 *  - **Continue**: adds `now − paused_at` to `paused_total_seconds`, clears
 *    `paused_at`, sets `status='active'`.
 *  - **Finish & Save**: sets `ended_at` and `duration_seconds = elapsed`, sets
 *    `status='completed'`, rebuilds PRs, then goes to the summary.
 */
export function PauseSheet({
  open,
  onOpenChange,
  onContinue,
  onFinish,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onContinue: () => Promise<unknown>;
  onFinish: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);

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
        </div>
      </SheetContent>
    </Sheet>
  );
}

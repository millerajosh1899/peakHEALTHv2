"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { formatDateMedium } from "@/lib/dates";
import { loadSwapCandidates, type SwapCandidate } from "../swap";

/**
 * P4.3: the swap picker.
 *
 * The plan's numbers for the new exercise come from `POST /api/v1/coach/plan/load`
 * after the pick; this sheet only chooses the exercise.
 */
export function SwapSheet({
  open,
  onOpenChange,
  currentExerciseId,
  currentName,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentExerciseId: string;
  currentName: string;
  onPick: (candidate: SwapCandidate) => void;
}) {
  // Keyed by the exercise being replaced: a list for another exercise is not
  // shown, so the sheet cannot offer a swap for the wrong row.
  const [loaded, setLoaded] = useState<{
    key: string;
    rows: SwapCandidate[];
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void loadSwapCandidates(currentExerciseId).then((rows) => {
      if (!cancelled) setLoaded({ key: currentExerciseId, rows });
    });
    return () => {
      cancelled = true;
    };
  }, [open, currentExerciseId]);

  const candidates = loaded && loaded.key === currentExerciseId ? loaded.rows : null;
  const sameMuscle = (candidates ?? []).filter((candidate) => candidate.sameMuscle);
  const others = (candidates ?? []).filter((candidate) => !candidate.sameMuscle);

  const option = (candidate: SwapCandidate) => (
    <li key={candidate.id}>
      <button
        type="button"
        onClick={() => onPick(candidate)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-card px-2 py-2 text-left text-sm hover:bg-raised active:bg-raised"
      >
        <span className="min-w-0 truncate">{candidate.name}</span>
        {candidate.lastUsedAt && (
          <span className="tnum shrink-0 font-mono text-[11px] text-muted">
            {formatDateMedium(candidate.lastUsedAt)}
          </span>
        )}
      </button>
    </li>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={`Swap ${currentName}`}
        description="Same muscle group first. The planner sets the new numbers."
      >
        {candidates === null ? (
          <Skeleton className="h-64 w-full" />
        ) : candidates.length === 0 ? (
          <p className="text-sm text-muted">No other exercises yet.</p>
        ) : (
          <div className="space-y-4">
            {sameMuscle.length > 0 && (
              <section>
                <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Same muscle group
                </h3>
                <ul className="divide-y divide-hairline">{sameMuscle.map(option)}</ul>
              </section>
            )}
            {others.length > 0 && (
              <section>
                <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Other exercises
                </h3>
                <ul className="divide-y divide-hairline">{others.map(option)}</ul>
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

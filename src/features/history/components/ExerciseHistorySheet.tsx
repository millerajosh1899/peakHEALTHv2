"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Trophy } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/Skeleton";
import type { SetType, WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import { PrSummary, prLabels, useActiveRecordsForExercise } from "@/features/prs";
import { listExerciseHistory } from "../exercise-history-repo";

/** Past sessions rendered before the list stops; the rest are summarised. */
const MAX_SESSIONS = 20;

/**
 * §7.3 exercise history, opened from a live workout's exercise card.
 *
 * The PR summary lives **here** rather than on the card, so the card stays about
 * logging: this sheet leads with the PRs for the workout's gym (Overall when there
 * is none) and then lists the past completed sessions for the exercise.
 */
export function ExerciseHistorySheet({
  open,
  onOpenChange,
  exerciseId,
  exerciseName,
  setTypes,
  unit,
  scope,
  scopeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Empty while the sheet is closed; the query is skipped then. */
  exerciseId: string;
  exerciseName: string;
  setTypes: SetType[];
  unit: WeightUnit;
  /** The workout's gym id, or `null` for Overall. */
  scope: string | null;
  scopeLabel: string;
}) {
  const sessions = useLiveQuery(
    async () => (open && exerciseId ? listExerciseHistory(exerciseId) : []),
    [open, exerciseId],
  );
  const records = useActiveRecordsForExercise(open && exerciseId ? exerciseId : undefined);

  const typeName = (id: string) => setTypes.find((type) => type.id === id)?.name ?? "—";
  const shown = (sessions ?? []).slice(0, MAX_SESSIONS);
  const hidden = (sessions?.length ?? 0) - shown.length;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={exerciseName || "Exercise history"} description="PRs and past sessions.">
        <div className="space-y-5">
          <section className="space-y-1">
            <h3 className="text-xs font-medium uppercase tracking-wider text-muted">PRs</h3>
            <div className="rounded-card border border-hairline p-3">
              <PrSummary records={records ?? []} scope={scope} scopeLabel={scopeLabel} />
            </div>
          </section>

          <section className="space-y-1">
            <h3 className="text-xs font-medium uppercase tracking-wider text-muted">
              Past sessions
            </h3>

            {sessions === undefined ? (
              <Skeleton className="h-24 w-full" />
            ) : sessions.length === 0 ? (
              <p className="rounded-card border border-hairline px-3 py-4 text-sm text-muted">
                No completed sessions yet. Finish this workout to start the history.
              </p>
            ) : (
              <ul className="space-y-3">
                {shown.map((session) => (
                  <li
                    key={session.workoutId}
                    className="rounded-card border border-hairline"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 border-b border-hairline px-3 py-2">
                      <span className="text-sm font-medium">
                        {formatDateShort(session.startedAt)}
                      </span>
                      <span className="text-xs text-muted">
                        {session.gymName ?? "No gym"} · {session.focusLabel}
                      </span>
                    </div>

                    {session.sets.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-muted">No sets were logged.</p>
                    ) : (
                      <ul className="divide-y divide-hairline">
                        {session.sets.map((set, index) => {
                          const setRecords = session.recordsBySetId.get(set.id) ?? [];
                          return (
                            <li
                              key={set.id}
                              className="flex flex-wrap items-center gap-2 px-3 py-1.5"
                            >
                              <span className="tnum w-5 shrink-0 text-center font-mono text-xs text-muted">
                                {index + 1}
                              </span>
                              <Chip>{typeName(set.set_type_id)}</Chip>
                              <span className="tnum font-mono text-sm">
                                {formatWeight(set.weight, unit)} × {set.reps}
                              </span>
                              {setRecords.length > 0 && (
                                <span className="flex items-center gap-1 text-xs text-accent">
                                  <Trophy aria-hidden className="h-3 w-3" />
                                  {[
                                    ...new Set(setRecords.flatMap((record) => prLabels(record))),
                                  ].join(" + ")}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {hidden > 0 && (
              <p className="text-xs text-muted">
                Showing the {MAX_SESSIONS} most recent sessions; {hidden} earlier not shown.
              </p>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

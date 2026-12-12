"use client";

import { ArrowLeftRight, ChevronDown, Minus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { ConfirmSheet } from "@/components/ui/Sheet";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/Collapsible";
import type { WeightUnit } from "@/lib/db-types";
import type { PlanExercise } from "@/lib/sync/apiTypes";
import {
  e1rmLabel,
  loadSourceLabel,
  repRangeLabel,
  weightLabel,
} from "../logic/format";

/**
 * P4.3: one exercise row of the preview.
 *
 * The headline is what the athlete acts on (name, sets × reps, weight); "why",
 * the load reason, the last performance and the estimate sit behind Details, so
 * the plan stays scannable on a phone.
 *
 * v5: the name at 14 in medium, the numbers in tabular mono, and the load source
 * as a quiet tag rather than an accent badge on every row.
 */
export function PlanExerciseRow({
  exercise,
  unit,
  onSwap,
  onRemove,
  onChangeSets,
  onChangeWeight,
}: {
  exercise: PlanExercise;
  unit: WeightUnit;
  onSwap: () => void;
  onRemove: () => void;
  onChangeSets: (delta: number) => void;
  onChangeWeight: (delta: number) => void;
}) {
  // Removing an exercise drops its sets from the plan, so it is confirmed.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const estimate = e1rmLabel(exercise.e1rmEstimate, unit);
  const hasDetails =
    Boolean(exercise.why) ||
    Boolean(exercise.loadReason) ||
    exercise.lastPerformance !== null ||
    estimate !== null;

  return (
    <>
    <li className="px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{exercise.exerciseName}</p>
          <p className="tnum mt-1 font-mono text-xs text-muted">
            {repRangeLabel(exercise.sets, exercise.repMin, exercise.repMax)}
            <span aria-hidden> · </span>
            {weightLabel(exercise, unit)}
          </p>
        </div>
        <Chip>{loadSourceLabel(exercise.loadSource)}</Chip>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div
          className="flex items-center gap-1"
          role="group"
          aria-label={`Sets for ${exercise.exerciseName}`}
        >
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            aria-label={`Fewer sets for ${exercise.exerciseName}`}
            disabled={exercise.sets <= 1}
            onClick={() => onChangeSets(-1)}
          >
            <Minus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>
          <span className="tnum w-8 text-center font-mono text-sm">{exercise.sets}</span>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            aria-label={`More sets for ${exercise.exerciseName}`}
            onClick={() => onChangeSets(1)}
          >
            <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>

        <div
          className="flex items-center gap-1"
          role="group"
          aria-label={`Weight for ${exercise.exerciseName}`}
        >
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            aria-label={`Lighter ${exercise.exerciseName}`}
            onClick={() => onChangeWeight(-1)}
          >
            <Minus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>
          <span className="tnum min-w-16 text-center font-mono text-[13px] text-muted">
            {exercise.weight === null ? "—" : weightLabel(exercise, unit)}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            aria-label={`Heavier ${exercise.exerciseName}`}
            onClick={() => onChangeWeight(1)}
          >
            <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Swap ${exercise.exerciseName}`}
            onClick={onSwap}
          >
            <ArrowLeftRight aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Swap
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            aria-label={`Remove ${exercise.exerciseName}`}
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
          </Button>
        </div>
      </div>

      {hasDetails && (
        <Collapsible className="mt-2">
          <CollapsibleTrigger className="group flex min-h-9 w-full items-center justify-between gap-2 rounded-control px-1 text-left text-xs text-muted transition-colors duration-[120ms] ease-out-soft hover:text-fg">
            Details
            <ChevronDown
              aria-hidden
              className="h-4 w-4 transition-transform duration-[160ms] ease-out-soft group-data-[state=open]:rotate-180"
              strokeWidth={1.5}
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <dl className="max-w-[68ch] space-y-1.5 pb-1 pl-1 text-xs leading-relaxed text-muted">
              {exercise.why && (
                <div>
                  <dt className="sr-only">Why this exercise</dt>
                  <dd>{exercise.why}</dd>
                </div>
              )}
              {exercise.loadReason && (
                <div>
                  <dt className="sr-only">Why this weight</dt>
                  <dd>{exercise.loadReason}</dd>
                </div>
              )}
              {exercise.lastPerformance && (
                <div>
                  <dt className="sr-only">Last performance</dt>
                  <dd>
                    Last: <span className="tnum font-mono">{exercise.lastPerformance.summary}</span>
                    {exercise.lastPerformance.date ? ` (${exercise.lastPerformance.date})` : ""}
                  </dd>
                </div>
              )}
              {estimate && (
                <div>
                  <dt className="sr-only">Estimate</dt>
                  <dd>{estimate}</dd>
                </div>
              )}
            </dl>
          </CollapsibleContent>
        </Collapsible>
      )}
    </li>

    {confirmOpen && (
      <ConfirmSheet
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Remove ${exercise.exerciseName}?`}
        message={`Its ${exercise.sets} set${exercise.sets === 1 ? "" : "s"} will be removed from this plan.`}
        confirmLabel="Remove"
        onConfirm={onRemove}
      />
    )}
    </>
  );
}

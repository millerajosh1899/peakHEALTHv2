"use client";

import { AlertTriangle, ChevronDown, Play, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { ConfirmSheet } from "@/components/ui/Sheet";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/Collapsible";
import type { WeightUnit } from "@/lib/db-types";
import type { Plan } from "@/lib/sync/apiTypes";
import { minutesLine, sourceLabel } from "../logic/format";
import { totalPlannedSets } from "../logic/planEdit";
import { PlanExerciseRow } from "./PlanExerciseRow";

/** "Superset A" for the first superset, "B" for the second, and so on. */
function supersetLetter(index: number): string {
  return String.fromCharCode(65 + (index % 26));
}

/** Block index -> its superset letter, counting only real supersets. */
function supersetLabels(blocks: Plan["blocks"]): Map<number, string> {
  const labels = new Map<number, string>();
  let count = 0;
  blocks.forEach((block, index) => {
    if (block.kind === "superset" && block.exercises.length > 1) {
      labels.set(index, supersetLetter(count));
      count += 1;
    }
  });
  return labels;
}

/**
 * P4.3: the plan preview.
 *
 * Every number here came from the API (or the athlete's own stepper edits), and
 * the Start button is the only way a plan becomes a workout.
 *
 * v5: a real plan sheet — title, sets and minutes in tabular figures, then one
 * row per exercise. The source is meta, so it is a quiet tag, not a badge.
 */
export function PlanPreview({
  plan,
  warnings,
  unit,
  starting,
  onRemove,
  onSwap,
  onChangeSets,
  onChangeWeight,
  onRebuild,
  onDiscard,
  onStart,
}: {
  plan: Plan;
  warnings: string[];
  unit: WeightUnit;
  starting: boolean;
  onRemove: (blockIndex: number, exerciseIndex: number) => void;
  onSwap: (blockIndex: number, exerciseIndex: number) => void;
  onChangeSets: (blockIndex: number, exerciseIndex: number, delta: number) => void;
  onChangeWeight: (blockIndex: number, exerciseIndex: number, delta: number) => void;
  onRebuild: () => void;
  onDiscard: () => void;
  onStart: () => void;
}) {
  const sets = totalPlannedSets(plan);
  const labels = supersetLabels(plan.blocks);
  // Discarding throws the plan away, so it is always confirmed.
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  return (
    <Card className="overflow-hidden">
      <header className="space-y-2 border-b border-hairline p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 text-base font-medium">{plan.title}</h2>
          <Chip>{sourceLabel(plan.source)}</Chip>
        </div>
        <p className="tnum font-mono text-xs text-muted">
          {minutesLine(plan.estimatedMinutes, plan.request.minutes)}
          <span aria-hidden> · </span>
          {sets} {sets === 1 ? "set" : "sets"}
        </p>
        {plan.focusSummary && (
          <p className="text-[13px] text-muted">{plan.focusSummary}</p>
        )}
        {warnings.length > 0 && (
          <ul className="space-y-1">
            {warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-2 text-xs text-warning">
                <AlertTriangle
                  aria-hidden
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.5}
                />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      {(plan.rationale || plan.nextStep) && (
        <Collapsible className="border-b border-hairline">
          <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between gap-2 px-5 py-3 text-left text-sm text-muted transition-colors duration-[120ms] ease-out-soft hover:text-fg">
            Why this plan
            <ChevronDown
              aria-hidden
              className="h-4 w-4 transition-transform duration-[160ms] ease-out-soft group-data-[state=open]:rotate-180"
              strokeWidth={1.5}
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="max-w-[68ch] space-y-2 px-5 pb-5 text-sm leading-relaxed text-muted">
              {plan.rationale && <p className="whitespace-pre-wrap">{plan.rationale}</p>}
              {plan.nextStep && (
                <p>
                  <span className="font-medium text-fg">Next step: </span>
                  {plan.nextStep}
                </p>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}

      <div className="divide-y divide-hairline">
        {plan.blocks.map((block, blockIndex) => {
          const label = labels.get(blockIndex) ?? null;
          const isSuperset = label !== null;
          return (
            <section
              key={`${blockIndex}-${block.kind}`}
              className={isSuperset ? "border-l-2 border-l-accent/40" : undefined}
              aria-label={label ? `Superset ${label}` : undefined}
            >
              {isSuperset && (
                <p className="px-4 pt-4 text-[11px] text-muted">
                  <span className="font-medium text-accent-ink">Superset {label}</span>
                  <span className="ml-2">
                    {block.restSeconds}s rest after each round
                  </span>
                </p>
              )}
              <ul className="divide-y divide-hairline">
                {block.exercises.map((exercise, exerciseIndex) => (
                  <PlanExerciseRow
                    key={`${exercise.exerciseId}-${exerciseIndex}`}
                    exercise={exercise}
                    unit={unit}
                    onSwap={() => onSwap(blockIndex, exerciseIndex)}
                    onRemove={() => onRemove(blockIndex, exerciseIndex)}
                    onChangeSets={(delta) => onChangeSets(blockIndex, exerciseIndex, delta)}
                    onChangeWeight={(delta) => onChangeWeight(blockIndex, exerciseIndex, delta)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <footer className="space-y-2 border-t border-hairline p-5">
        <Button size="lg" className="w-full" disabled={starting} onClick={onStart}>
          <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          {starting ? "Starting…" : "Start workout"}
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onRebuild}>
            <RotateCcw aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Rebuild
          </Button>
          <Button variant="ghost" className="flex-1" onClick={() => setConfirmDiscard(true)}>
            <Trash2 aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
            Discard
          </Button>
        </div>
      </footer>

      {confirmDiscard && (
        <ConfirmSheet
          open={confirmDiscard}
          onOpenChange={setConfirmDiscard}
          title="Discard this plan?"
          message="The plan goes away and you can build a new one."
          confirmLabel="Discard"
          onConfirm={onDiscard}
        />
      )}
    </Card>
  );
}

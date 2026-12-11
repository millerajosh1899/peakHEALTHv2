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
      <header className="space-y-2 border-b border-hairline p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 text-base font-semibold">{plan.title}</h2>
          <Chip tone="accent">{sourceLabel(plan.source)}</Chip>
        </div>
        <p className="tnum font-mono text-xs text-muted">
          {minutesLine(plan.estimatedMinutes, plan.request.minutes)}
          <span aria-hidden> · </span>
          {sets} {sets === 1 ? "set" : "sets"}
        </p>
        {plan.focusSummary && <p className="text-sm text-muted">{plan.focusSummary}</p>}
        {warnings.length > 0 && (
          <ul className="space-y-1">
            {warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-2 text-xs text-warning">
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      {(plan.rationale || plan.nextStep) && (
        <Collapsible className="border-b border-hairline">
          <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium">
            Why this plan
            <ChevronDown
              aria-hidden
              className="h-4 w-4 text-muted transition-transform group-data-[state=open]:rotate-180"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="space-y-2 px-4 pb-4 text-sm text-muted">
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
              className={isSuperset ? "border-l-2 border-l-accent/60" : undefined}
              aria-label={label ? `Superset ${label}` : undefined}
            >
              {isSuperset && (
                <p className="px-3 pt-3 text-[11px] font-semibold uppercase tracking-wider text-accent">
                  Superset {label}
                  <span className="ml-2 font-normal normal-case tracking-normal text-muted">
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

      <footer className="space-y-2 border-t border-hairline p-4">
        <Button size="lg" className="w-full" disabled={starting} onClick={onStart}>
          <Play aria-hidden className="h-5 w-5" />
          {starting ? "Starting…" : "Start workout"}
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onRebuild}>
            <RotateCcw aria-hidden className="h-4 w-4" />
            Rebuild
          </Button>
          <Button variant="ghost" className="flex-1" onClick={() => setConfirmDiscard(true)}>
            <Trash2 aria-hidden className="h-4 w-4" />
            Discard
          </Button>
        </div>
      </footer>

      {confirmDiscard && (
        <ConfirmSheet
          open={confirmDiscard}
          onOpenChange={setConfirmDiscard}
          title="Discard this plan?"
          message="The plan goes away. You can build a new one."
          confirmLabel="Discard"
          onConfirm={onDiscard}
        />
      )}
    </Card>
  );
}

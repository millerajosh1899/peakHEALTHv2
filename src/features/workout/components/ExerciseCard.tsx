"use client";

import { Check, ChevronDown, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleHeader,
} from "@/components/ui/Collapsible";
import type {
  Exercise,
  MuscleGroup,
  PlateConfig,
  PrRecord,
  SetType,
  WeightUnit,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import type { PlateConfigLike } from "@/features/plates";
import { isExerciseComplete } from "../logic/totals";
import { SetRow } from "./SetRow";

/**
 * §7.3 exercise card.
 *
 * Collapsed: name, muscle group chips, `x/y sets`, and a tick badge when every
 * set is complete. Expanded: the exercise header plus the set rows.
 *
 * The PR summary that §7.3 places in the exercise header is added in Phase 4 by
 * the `prSummary` slot, so this component does not need to know about PRs.
 */
export function ExerciseCard({
  exercise,
  sets,
  setTypes,
  muscleGroups,
  unit,
  plateWeights,
  open,
  onOpenChange,
  onAddSet,
  onUpdateSet,
  onToggleComplete,
  onDeleteSet,
  onRemove,
  onOpenPlateCalculator,
  plateConfigFor,
  prSummary,
  prBySetId,
  scopeLabels,
}: {
  link: WorkoutExercise;
  exercise: Exercise;
  sets: WorkoutSet[];
  setTypes: SetType[];
  muscleGroups: MuscleGroup[];
  unit: WeightUnit;
  plateWeights: number[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddSet: () => void;
  onUpdateSet: (setId: string, patch: Partial<WorkoutSet>) => void;
  onToggleComplete: (setId: string, completed: boolean) => void;
  onDeleteSet: (setId: string) => void;
  onRemove: () => void;
  onOpenPlateCalculator: (setId: string) => void;
  plateConfigFor: (set: WorkoutSet) => PlateConfigLike;
  prSummary?: React.ReactNode;
  /** PR records keyed by the set that created them (PR-12). */
  prBySetId?: Map<string, PrRecord[]>;
  /** scope value -> display name, for PR badges. */
  scopeLabels?: Record<string, string>;
}) {
  const complete = isExerciseComplete(sets);
  const completedCount = sets.filter((set) => set.completed).length;
  const muscleLabels = exercise.muscle_group_ids
    .map((id) => muscleGroups.find((group) => group.id === id)?.name)
    .filter((label): label is string => Boolean(label));

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="card-edge rounded-card border border-hairline bg-card"
    >
      <CollapsibleHeader
        trailing={
          <span className="flex shrink-0 items-center gap-2">
            <span className="tnum font-mono text-xs text-muted">
              {completedCount}/{sets.length} sets
            </span>
            {complete && (
              <span
                aria-label="All sets complete"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-accent"
              >
                <Check aria-hidden className="h-3 w-3" style={{ color: "var(--accent-fg)" }} />
              </span>
            )}
          </span>
        }
      >
        <span className="block truncate">{exercise.name}</span>
        {muscleLabels.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {muscleLabels.map((label) => (
              <Chip key={label}>{label}</Chip>
            ))}
          </span>
        )}
      </CollapsibleHeader>

      <CollapsibleContent className="border-t border-hairline">
        {prSummary}

        {exercise.notes.trim() && (
          <p className="whitespace-pre-wrap border-b border-hairline px-4 py-2 text-xs text-muted">
            {exercise.notes}
          </p>
        )}

        {sets.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">
            No sets yet. Add one to start logging.
          </p>
        ) : (
          <ul className="divide-y divide-hairline">
            {sets.map((set, index) => (
              <SetRow
                key={set.id}
                index={index}
                set={set}
                setTypes={setTypes}
                unit={unit}
                plateCalcEnabled={exercise.plate_calc_enabled}
                plateWeights={plateWeights}
                plateConfig={plateConfigFor(set)}
                onUpdate={(patch) => onUpdateSet(set.id, patch)}
                onToggleComplete={(completed) => onToggleComplete(set.id, completed)}
                onDelete={() => onDeleteSet(set.id)}
                onOpenPlateCalculator={() => onOpenPlateCalculator(set.id)}
                prRecords={prBySetId?.get(set.id) ?? []}
                scopeLabels={scopeLabels}
              />
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between gap-2 p-3">
          <Button variant="outline" size="sm" onClick={onAddSet}>
            <Plus aria-hidden className="h-4 w-4" />
            Add set
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            aria-label={`Remove ${exercise.name} from this workout`}
          >
            <Trash2 aria-hidden className="h-4 w-4 text-danger" />
            Remove
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export { ChevronDown };
export type { PlateConfig };

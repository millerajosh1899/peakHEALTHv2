"use client";

import { Check, ChevronDown, ChevronUp, History, Plus, StickyNote, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { NotesSheet } from "@/components/ui/NotesSheet";
import { ConfirmSheet } from "@/components/ui/Sheet";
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
 * The header carries the History button, so it stays reachable whether or not the
 * card is expanded; the body is the exercise notes and the set rows.
 *
 * PRs are deliberately **not** shown here. They live in the exercise history sheet
 * (D-25), which `onOpenHistory` opens, so the card stays about logging.
 */
export function ExerciseCard({
  link,
  exercise,
  sets,
  setTypes,
  muscleGroups,
  unit,
  open,
  onOpenChange,
  onAddSet,
  onUpdateSet,
  onToggleComplete,
  onDeleteSet,
  onRemove,
  onOpenPlateCalculator,
  plateConfigFor,
  onOpenHistory,
  onUpdateNotes,
  superset,
  prBySetId,
  scopeLabels,
}: {
  link: WorkoutExercise;
  exercise: Exercise;
  sets: WorkoutSet[];
  setTypes: SetType[];
  muscleGroups: MuscleGroup[];
  unit: WeightUnit;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddSet: () => void;
  onUpdateSet: (setId: string, patch: Partial<WorkoutSet>) => void;
  onToggleComplete: (setId: string, completed: boolean) => void;
  onDeleteSet: (setId: string) => void;
  onRemove: () => void;
  onOpenPlateCalculator: (setId: string) => void;
  plateConfigFor: (set: WorkoutSet) => PlateConfigLike;
  /** Opens the exercise history sheet: PRs and past sessions (§7.3, D-25). */
  onOpenHistory: () => void;
  /** Persists the workout-specific note for this exercise (`link.notes`). */
  onUpdateNotes: (notes: string) => void;
  /** Present when this card is a member of a superset, for reordering. */
  superset?: {
    index: number;
    total: number;
    onMoveUp: () => void;
    onMoveDown: () => void;
  };
  /** PR records keyed by the set that created them (PR-12). */
  prBySetId?: Map<string, PrRecord[]>;
  /** scope value -> display name, for PR badges. */
  scopeLabels?: Record<string, string>;
}) {
  const complete = isExerciseComplete(sets);
  const completedCount = sets.filter((set) => set.completed).length;
  // The next set the athlete still has to log carries the accent tick.
  const nextSetIndex = sets.findIndex((set) => !set.completed);
  const [notesOpen, setNotesOpen] = useState(false);
  // Removing an exercise deletes its sets, so it is always confirmed.
  const [confirmRemove, setConfirmRemove] = useState(false);
  const muscleLabels = exercise.muscle_group_ids
    .map((id) => muscleGroups.find((group) => group.id === id)?.name)
    .filter((label): label is string => Boolean(label));

  return (
    <>
      <Collapsible
        open={open}
        onOpenChange={onOpenChange}
        className={
          // §2: a finished exercise gets the same green outline as a superset.
          complete
            ? "card-edge rounded-card border border-success/50 bg-card"
            : "card-edge rounded-card border border-hairline bg-card"
        }
      >
      <CollapsibleHeader
        action={
          <span className="flex items-center gap-1">
            {superset && (
              <>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Move ${exercise.name} up in superset`}
                  disabled={superset.index === 0}
                  onClick={superset.onMoveUp}
                >
                  <ChevronUp aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Move ${exercise.name} down in superset`}
                  disabled={superset.index === superset.total - 1}
                  onClick={superset.onMoveDown}
                >
                  <ChevronDown aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                </Button>
              </>
            )}
            <Button
              variant={link.notes.trim() ? "secondary" : "ghost"}
              size="icon"
              onClick={() => setNotesOpen(true)}
              aria-label={`Note for ${exercise.name}`}
            >
              <StickyNote aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onOpenHistory}
              aria-label={`History for ${exercise.name}`}
            >
              <History aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </span>
        }
        trailing={
          <span className="flex shrink-0 items-center gap-2">
            <span className="tnum font-mono text-xs text-muted">
              {completedCount}/{sets.length} sets
            </span>
            {complete && (
              <span
                aria-label="All sets complete"
                className="inline-flex items-center gap-1 rounded-tag border border-hairline bg-raised px-2 py-0.5 text-xs font-medium text-success"
              >
                <Check aria-hidden className="h-3 w-3" strokeWidth={1.5} />
                Complete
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
        {exercise.notes.trim() && (
          <p className="whitespace-pre-wrap border-b border-hairline px-4 py-3 text-xs text-muted">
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
                plateConfig={plateConfigFor(set)}
                onUpdate={(patch) => onUpdateSet(set.id, patch)}
                onToggleComplete={(completed) => onToggleComplete(set.id, completed)}
                onDelete={() => onDeleteSet(set.id)}
                onOpenPlateCalculator={() => onOpenPlateCalculator(set.id)}
                prRecords={prBySetId?.get(set.id) ?? []}
                scopeLabels={scopeLabels}
                current={index === nextSetIndex}
              />
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between gap-2 p-3">
          <Button variant="outline" size="sm" onClick={onAddSet}>
            <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Add set
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove ${exercise.name} from this workout`}
            onClick={() => setConfirmRemove(true)}
          >
            <Trash2 aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
            Remove
          </Button>
        </div>
      </CollapsibleContent>
      </Collapsible>

      <NotesSheet
        open={notesOpen}
        onOpenChange={setNotesOpen}
        title={`Note — ${exercise.name}`}
        value={link.notes}
        onSave={onUpdateNotes}
      />

      {confirmRemove && (
        <ConfirmSheet
          open={confirmRemove}
          onOpenChange={setConfirmRemove}
          title={`Remove ${exercise.name}?`}
          message={`It and its ${sets.length} set${sets.length === 1 ? "" : "s"} will be removed from this workout. This cannot be undone.`}
          confirmLabel="Remove"
          onConfirm={onRemove}
        />
      )}
    </>
  );
}

export { ChevronDown };
export type { PlateConfig };

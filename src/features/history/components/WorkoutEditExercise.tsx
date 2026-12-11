"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { emptyPlateConfig, PlateCalculatorSheet } from "@/features/plates";
import type { PlateConfig, SetType, WeightUnit } from "@/lib/db-types";
import { SetRow } from "@/features/workout/components/SetRow";
import { warmupSetTypeId } from "@/features/workout/logic/prefill";
import type { WorkoutDetailExercise } from "../detail-repo";
import {
  addSetAndRebuild,
  deleteSetAndRebuild,
  editSetAndRebuild,
  removeExerciseAndRebuild,
} from "../edit-repo";

/**
 * §7.7 edit mode for one exercise: "add, edit, or delete sets; change set types;
 * edit exercise notes".
 *
 * Reuses `SetRow` from the live workout, so set editing behaves identically
 * whether the workout is in progress or historical. Every mutation rebuilds that
 * exercise's PR boards (PR-11).
 */
export function WorkoutEditExercise({
  exercise,
  workoutId,
  gymId,
  setTypes,
  unit,
  plateWeights,
  scopeLabels,
  onChanged,
}: {
  exercise: WorkoutDetailExercise;
  workoutId: string;
  gymId: string | null;
  setTypes: SetType[];
  unit: WeightUnit;
  plateWeights: number[];
  scopeLabels: Record<string, string>;
  /** Called after each mutation so the page can refetch the detail. */
  onChanged: () => void;
}) {
  const [plateSetId, setPlateSetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Removing an exercise deletes its sets, so it is always confirmed.
  const [confirmRemove, setConfirmRemove] = useState(false);

  // §7.3: an exercise's first set is a warm-up.
  const firstSetTypeId = warmupSetTypeId(setTypes);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const plateConfigFor = (config: PlateConfig | null): PlateConfig =>
    config ?? (emptyPlateConfig(exercise.barWeight, exercise.plateMode) as PlateConfig);

  const plateSet = plateSetId
    ? exercise.sets.find((set) => set.id === plateSetId)
    : undefined;

  return (
    <>
    <section className="card-edge rounded-card border border-accent bg-card">
      <header className="flex items-start justify-between gap-2 border-b border-hairline px-4 py-3">
        <h3 className="text-sm font-semibold">
          {exercise.name}
          {exercise.isArchived && <span className="text-muted"> (archived)</span>}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label={`Remove ${exercise.name} from this workout`}
          onClick={() => setConfirmRemove(true)}
        >
          <Trash2 aria-hidden className="h-4 w-4 text-danger" />
          Remove
        </Button>
      </header>

      {exercise.sets.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">No sets yet.</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {exercise.sets.map((set, index) => (
            <SetRow
              key={set.id}
              index={index}
              set={set}
              setTypes={setTypes}
              unit={unit}
              plateCalcEnabled={exercise.plateCalcEnabled}
              plateConfig={plateConfigFor(set.plate_config)}
              prRecords={exercise.recordsBySetId.get(set.id) ?? []}
              scopeLabels={scopeLabels}
              disabled={busy}
              onUpdate={(patch) => void run(() => editSetAndRebuild(set.id, patch))}
              onToggleComplete={(completed) =>
                void run(() =>
                  editSetAndRebuild(set.id, {
                    completed,
                    completed_at: completed ? new Date().toISOString() : null,
                  }),
                )
              }
              onDelete={() => void run(() => deleteSetAndRebuild(set.id))}
              onOpenPlateCalculator={() => setPlateSetId(set.id)}
            />
          ))}
        </ul>
      )}

      <div className="p-3">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            void run(() =>
              addSetAndRebuild({
                workoutId,
                workoutExerciseId: exercise.linkId,
                exerciseId: exercise.exerciseId,
                gymId,
                previousSet: exercise.sets.at(-1),
                firstSetTypeId,
              }),
            )
          }
        >
          <Plus aria-hidden className="h-4 w-4" />
          Add set
        </Button>
      </div>

      {plateSet && (
        <PlateCalculatorSheet
          open={Boolean(plateSetId)}
          onOpenChange={(open) => {
            if (!open) setPlateSetId(null);
          }}
          value={plateConfigFor(plateSet.plate_config)}
          plateWeights={plateWeights}
          unit={unit}
          onChange={(next: PlateConfig) => {
            void run(() =>
              editSetAndRebuild(plateSet.id, {
                plate_config: next,
                weight: plateTotal(next),
              }),
            );
          }}
        />
      )}
    </section>

    {confirmRemove && (
      <ConfirmSheet
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={`Remove ${exercise.name}?`}
        message={`It and its ${exercise.sets.length} set${
          exercise.sets.length === 1 ? "" : "s"
        } will be removed from this workout. PRs are rebuilt afterwards.`}
        confirmLabel="Remove"
        onConfirm={() =>
          void run(() => removeExerciseAndRebuild(exercise.linkId, exercise.exerciseId))
        }
      />
    )}
    </>
  );
}

/** Local total so this component does not reach into the plate module. */
function plateTotal(config: PlateConfig): number {
  const perSide = Object.entries(config.plates).reduce(
    (sum, [weight, count]) => sum + Number(weight) * count,
    0,
  );
  return (
    Math.round((config.bar + perSide * (config.mode === "per_side" ? 2 : 1)) * 1000) / 1000
  );
}

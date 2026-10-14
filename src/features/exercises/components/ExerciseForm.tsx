"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/MultiSelect";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { Switch } from "@/components/ui/Switch";
import type { Exercise, ExerciseType, PlateMode } from "@/lib/db-types";
import { exerciseFormSchema } from "@/lib/zod-schemas";
import type { ExerciseInput } from "../repo";

const TYPE_LABELS: Record<ExerciseType, string> = {
  weight: "Weight Lifting",
  cardio: "Cardio",
};

const PLATE_MODE_LABELS: Record<PlateMode, string> = {
  per_side: "Per side",
  total: "Total (includes bar)",
};

/** Create or edit one exercise (§7.9 Exercise Library). */
export function ExerciseForm({
  open,
  onOpenChange,
  initial,
  equipmentOptions,
  muscleGroupOptions,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: Exercise;
  equipmentOptions: MultiSelectOption[];
  muscleGroupOptions: MultiSelectOption[];
  onSubmit: (input: ExerciseInput) => Promise<unknown>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<ExerciseType>(initial?.type ?? "weight");
  const [equipmentId, setEquipmentId] = useState(initial?.equipment_id ?? "");
  const [muscleIds, setMuscleIds] = useState<string[]>(initial?.muscle_group_ids ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [plateCalc, setPlateCalc] = useState(initial?.plate_calc_enabled ?? false);
  const [barWeight, setBarWeight] = useState(String(initial?.bar_weight ?? 45));
  const [plateMode, setPlateMode] = useState<PlateMode>(initial?.plate_mode ?? "per_side");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const parsed = exerciseFormSchema.safeParse({
      name,
      type,
      equipment_id: equipmentId || null,
      muscle_group_ids: muscleIds,
      notes,
      plate_calc_enabled: plateCalc,
      bar_weight: Number.parseFloat(barWeight) || 0,
      plate_mode: plateMode,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onSubmit(parsed.data);
      onOpenChange(false);
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Could not save exercise",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={initial ? "Edit exercise" : "New exercise"}
        description="Saved to this device. Used for logging, PRs and analytics."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Field label="Name" htmlFor="exercise-name">
            <Input
              id="exercise-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Barbell Back Squat"
            />
          </Field>

          <Field label="Type" htmlFor="exercise-type">
            <select
              id="exercise-type"
              value={type}
              onChange={(event) => setType(event.target.value as ExerciseType)}
              className="min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-sm text-fg"
            >
              {(Object.keys(TYPE_LABELS) as ExerciseType[]).map((value) => (
                <option key={value} value={value}>
                  {TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Equipment" htmlFor="exercise-equipment">
            <select
              id="exercise-equipment"
              value={equipmentId}
              onChange={(event) => setEquipmentId(event.target.value)}
              className="min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-sm text-fg"
            >
              <option value="">None</option>
              {equipmentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <div className="space-y-1">
            <span className="block text-xs font-medium text-muted">Muscle groups</span>
            <MultiSelect
              id="exercise-muscles"
              options={muscleGroupOptions}
              selected={muscleIds}
              onChange={setMuscleIds}
              placeholder="None"
              emptyLabel="Add muscle groups in Settings first"
            />
            <p className="text-xs text-muted">
              Volume and sets are split evenly across these when charts are built.
            </p>
          </div>

          <Field label="Notes" htmlFor="exercise-notes">
            <Textarea
              id="exercise-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Setup cues, grip, tempo…"
            />
          </Field>

          <div className="space-y-3 rounded-card border border-hairline p-3">
            <span className="flex items-center justify-between gap-3">
              <span className="text-sm">Plate calculator</span>
              <Switch
                checked={plateCalc}
                onCheckedChange={setPlateCalc}
                aria-label="Enable plate calculator for this exercise"
              />
            </span>

            {plateCalc && (
              <>
                <Field label="Default bar weight" htmlFor="exercise-bar">
                  <Input
                    selectOnFocus
                    id="exercise-bar"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0"
                    value={barWeight}
                    onChange={(event) => setBarWeight(event.target.value)}
                  />
                </Field>
                <Field label="Plate entry mode" htmlFor="exercise-plate-mode">
                  <select
                    id="exercise-plate-mode"
                    value={plateMode}
                    onChange={(event) => setPlateMode(event.target.value as PlateMode)}
                    className="min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-sm text-fg"
                  >
                    {(Object.keys(PLATE_MODE_LABELS) as PlateMode[]).map((value) => (
                      <option key={value} value={value}>
                        {PLATE_MODE_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {initial ? "Save changes" : "Create exercise"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

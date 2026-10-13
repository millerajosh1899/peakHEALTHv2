"use client";

import { Calculator, Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { NumberStepper } from "@/components/ui/NumberStepper";
import type { PlateConfig, PrRecord, SetType, WeightUnit, WorkoutSet } from "@/lib/db-types";
import { smallestPlateStep, type PlateConfigLike } from "@/features/plates";
import { PrBadge } from "@/features/prs";

/**
 * §7.3 set row for a weight exercise:
 * `#` · Set type chip (tap to change) · Weight (stepper) · Reps (stepper) ·
 * Complete checkbox, plus the plate button when the exercise enables it.
 *
 * §11: completed sets get a left accent rail.
 */
export function SetRow({
  index,
  set,
  setTypes,
  unit,
  plateCalcEnabled,
  plateWeights,
  plateConfig,
  onUpdate,
  onToggleComplete,
  onDelete,
  onOpenPlateCalculator,
  prRecords = [],
  scopeLabels = {},
  disabled = false,
}: {
  index: number;
  set: WorkoutSet;
  setTypes: SetType[];
  unit: WeightUnit;
  plateCalcEnabled: boolean;
  plateWeights: number[];
  plateConfig: PlateConfigLike;
  onUpdate: (patch: Partial<WorkoutSet>) => void;
  onToggleComplete: (completed: boolean) => void;
  onDelete: () => void;
  onOpenPlateCalculator: () => void;
  /** PR records this set created (PR-12: looked up, never stored on the set). */
  prRecords?: PrRecord[];
  /** scope value -> display name, for the badge's scope qualifier. */
  scopeLabels?: Record<string, string>;
  disabled?: boolean;
}) {
  const setType = setTypes.find((type) => type.id === set.set_type_id);
  // §7.3: the weight step is the smallest plate x 2 when per side.
  const step = plateCalcEnabled
    ? smallestPlateStep(plateWeights, plateConfig.mode) || 5
    : 5;

  const cycleSetType = () => {
    if (setTypes.length === 0) return;
    const currentIndex = setTypes.findIndex((type) => type.id === set.set_type_id);
    const next = setTypes[(currentIndex + 1) % setTypes.length];
    onUpdate({ set_type_id: next.id });
  };

  return (
    <li
      className={
        set.completed
          ? "border-l-2 border-accent bg-accent-soft/40 py-2 pl-2 pr-1"
          : "border-l-2 border-transparent py-2 pl-2 pr-1"
      }
    >
      <div className="flex items-center gap-2">
        <span className="tnum w-6 shrink-0 text-center font-mono text-xs text-muted">
          {index + 1}
        </span>

        <button
          type="button"
          onClick={cycleSetType}
          disabled={disabled}
          aria-label={`Set type: ${setType?.name ?? "Unknown"}. Tap to change.`}
          className="shrink-0"
        >
          <Chip tone={setType?.counts_for_prs ? "accent" : "neutral"}>
            {setType?.name ?? "—"}
          </Chip>
        </button>

        <NumberStepper
          value={set.weight}
          step={step}
          min={0}
          ariaLabel={`Weight for set ${index + 1}`}
          onChange={(next) => {
            // §7.3: "Typing a weight manually clears that set's plate_config
            // unless the typed value equals the computed total."
            const patch: Partial<WorkoutSet> = { weight: next === "" ? 0 : next };
            if (typeof next === "number" && next !== plateConfigTotal(plateConfig)) {
              patch.plate_config = null;
            }
            onUpdate(patch);
          }}
          className="min-w-0 flex-1"
        />

        <NumberStepper
          value={set.reps}
          step={1}
          min={0}
          inputMode="numeric"
          ariaLabel={`Reps for set ${index + 1}`}
          onChange={(next) => onUpdate({ reps: next === "" ? 0 : next })}
          className="w-28 shrink-0"
        />

        {plateCalcEnabled && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Open plate calculator for set ${index + 1}`}
            disabled={disabled}
            onClick={onOpenPlateCalculator}
          >
            <Calculator aria-hidden className="h-4 w-4" />
          </Button>
        )}

        <Button
          size="icon"
          variant={set.completed ? "primary" : "outline"}
          aria-label={
            set.completed ? `Mark set ${index + 1} incomplete` : `Complete set ${index + 1}`
          }
          aria-pressed={set.completed}
          disabled={disabled}
          onClick={() => onToggleComplete(!set.completed)}
        >
          <Check aria-hidden className="h-4 w-4" />
        </Button>

        <Button
          size="icon"
          variant="ghost"
          aria-label={`Delete set ${index + 1}`}
          disabled={disabled}
          onClick={onDelete}
        >
          <Trash2 aria-hidden className="h-4 w-4 text-danger" />
        </Button>
      </div>

      {set.plate_config && plateCalcEnabled && (
        <p className="tnum mt-1 pl-8 font-mono text-xs text-muted">
          {describePlateConfig(set.plate_config, unit)}
        </p>
      )}

      {/* PR-14: the badge appears on the row as soon as the set is complete. */}
      {prRecords.length > 0 && (
        <div className="mt-1 pl-8">
          <PrBadge records={prRecords} scopeLabels={scopeLabels} />
        </div>
      )}
    </li>
  );
}

/** Local mirror of the total so this row does not import the calculator sheet. */
function plateConfigTotal(config: PlateConfigLike): number {
  const perSide = Object.entries(config.plates).reduce(
    (sum, [weight, count]) => sum + Number(weight) * count,
    0,
  );
  return Math.round((config.bar + perSide * (config.mode === "per_side" ? 2 : 1)) * 1000) / 1000;
}

/** A compact "bar 45 + 45 + 45 per side" summary of the loaded plates. */
function describePlateConfig(config: PlateConfig, unit: WeightUnit): string {
  const parts = Object.entries(config.plates)
    .flatMap(([weight, count]) => Array.from({ length: count }, () => weight))
    .sort((a, b) => Number(b) - Number(a));
  if (parts.length === 0) return `bar ${config.bar} ${unit}`;
  return `bar ${config.bar} + ${parts.join(" + ")} per side (${unit})`;
}

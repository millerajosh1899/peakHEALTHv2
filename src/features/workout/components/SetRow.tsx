"use client";

import { Calculator, Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, NumberDraftInput } from "@/components/ui/Input";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";
import type { PlateConfig, PrRecord, SetType, WeightUnit, WorkoutSet } from "@/lib/db-types";
import type { PlateConfigLike } from "@/features/plates";
import { PrBadge } from "@/features/prs";

/**
 * §7.3 set row for a weight exercise, laid out on one line:
 * `Set #` · set type · Reps · Weight · plate calculator · complete · delete.
 *
 * Weight and reps are narrow plain text boxes (no ± steppers) sized to the value
 * they hold, with their captions above so the row still fits a phone without
 * scrolling.
 *
 * v5 signature: a 2px tick in the left gutter. Muted for a set already logged,
 * accent for the set in front of you, nothing for the sets still ahead.
 */
export function SetRow({
  index,
  set,
  setTypes,
  unit,
  plateCalcEnabled,
  plateConfig,
  onUpdate,
  onToggleComplete,
  onDelete,
  onOpenPlateCalculator,
  prRecords = [],
  scopeLabels = {},
  disabled = false,
  current = false,
}: {
  index: number;
  set: WorkoutSet;
  setTypes: SetType[];
  unit: WeightUnit;
  plateCalcEnabled: boolean;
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
  /** True for the next set the athlete still has to log. */
  current?: boolean;
}) {
  // §7.9: set types keep their configured order, not A-Z.
  const setType = setTypes.find((type) => type.id === set.set_type_id);
  // Deleting a set is one tap away from the row, so it is always confirmed.
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <>
      <li className="relative py-2 pl-3 pr-1.5">
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-2 left-0 w-0.5 rounded-full",
            set.completed ? "bg-muted" : current ? "bg-accent" : "bg-transparent",
          )}
        />
        <div className="flex items-end gap-2">
          <label className="flex min-w-0 max-w-56 flex-1 flex-col gap-1">
            <span className="text-xs text-muted">Set {index + 1}</span>
            <select
              value={set.set_type_id}
              disabled={disabled}
              onChange={(event) => onUpdate({ set_type_id: event.target.value })}
              aria-label={`Set type for set ${index + 1}`}
              className="min-h-12 w-full min-w-0 rounded-control border border-hairline bg-card px-3 text-xs text-fg disabled:opacity-50"
            >
              {setType === undefined && <option value={set.set_type_id}>—</option>}
              {setTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex w-10 shrink-0 flex-col gap-1">
            <span className="text-xs text-muted">Reps</span>
            <Input
              selectOnFocus
              type="text"
              inputMode="numeric"
              disabled={disabled}
              aria-label={`Reps for set ${index + 1}`}
              value={String(set.reps)}
              onChange={(event) => {
                const raw = event.target.value.trim();
                const parsed = Number.parseFloat(raw);
                // Ignore transient non-numeric input rather than fighting the user.
                if (raw !== "" && !Number.isFinite(parsed)) return;
                // Reps are always whole numbers.
                onUpdate({ reps: raw === "" ? 0 : Math.round(parsed) });
              }}
              // 16px minimum so iOS Safari does not zoom when the field is focused.
              className="tnum px-1 text-center font-mono text-base"
            />
          </label>

          <label className="flex w-12 shrink-0 flex-col gap-1">
            <span className="text-xs text-muted">Weight</span>
            <NumberDraftInput
              selectOnFocus
              type="text"
              inputMode="decimal"
              disabled={disabled}
              aria-label={`Weight for set ${index + 1}`}
              value={set.weight}
              onCommit={(next) => {
                // Decimals are allowed (e.g. a half-pound plate); round to 2 dp to
                // avoid floating-point noise like 45.5000000001.
                const rounded = Math.round(next * 100) / 100;
                const patch: Partial<WorkoutSet> = { weight: rounded };
                // §7.3: "Typing a weight manually clears that set's plate_config
                // unless the typed value equals the computed total."
                if (rounded !== plateConfigTotal(plateConfig)) {
                  patch.plate_config = null;
                }
                onUpdate(patch);
              }}
              // 16px minimum so iOS Safari does not zoom when the field is focused.
              className="tnum px-1 text-center font-mono text-base"
            />
          </label>

          {plateCalcEnabled && (
            <Button
              size="icon"
              variant="ghost"
              className="ml-auto"
              aria-label={`Open plate calculator for set ${index + 1}`}
              disabled={disabled}
              onClick={onOpenPlateCalculator}
            >
              <Calculator aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          )}

          <Button
            size="icon"
            variant="ghost"
            className={cn(
              "rounded-full border",
              plateCalcEnabled ? undefined : "ml-auto",
              set.completed
                ? "border-success bg-success/15 text-success"
                : "border-hairline text-transparent",
            )}
            aria-label={
              set.completed ? `Mark set ${index + 1} incomplete` : `Complete set ${index + 1}`
            }
            aria-pressed={set.completed}
            disabled={disabled}
            onClick={() => onToggleComplete(!set.completed)}
          >
            <Check aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            aria-label={`Delete set ${index + 1}`}
            disabled={disabled}
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
          </Button>
        </div>

        {/* Planner P4.4: a planned set shows the plan's rep range, not a hidden goal. */}
        {targetLabel(set) && (
          <p className="mt-2 text-xs text-muted">Target {targetLabel(set)}</p>
        )}

        {set.plate_config && plateCalcEnabled && (
          <p className="tnum mt-2 font-mono text-xs text-muted">
            {describePlateConfig(set.plate_config, unit)}
          </p>
        )}

        {/* PR-14: the badge appears on the row as soon as the set is complete. */}
        {prRecords.length > 0 && (
          <div className="mt-2">
            <PrBadge records={prRecords} scopeLabels={scopeLabels} />
          </div>
        )}
      </li>

      {confirmOpen && (
        <ConfirmSheet
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Delete set ${index + 1}?`}
          message="This set will be removed from the workout. This cannot be undone."
          confirmLabel="Delete set"
          onConfirm={onDelete}
        />
      )}
    </>
  );
}

/** "8–10 reps", or null on a set that did not come from a plan. */
function targetLabel(set: WorkoutSet): string | null {
  if (set.target_reps_min === null || set.target_reps_min === undefined) return null;
  const min = set.target_reps_min;
  const max = set.target_reps_max ?? min;
  return max > min ? `${min}–${max} reps` : `${min} reps`;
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

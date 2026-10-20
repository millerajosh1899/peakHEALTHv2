"use client";

import { Wand2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { plateColor } from "@/lib/theme";
import type { PlateConfig, PlateMode, WeightUnit } from "@/lib/db-types";
import { formatWeightValue } from "@/lib/units";
import {
  computePlateTotal,
  countPlatesPerSide,
  solvePlates,
  withPlateCount,
  type PlateConfigLike,
} from "../logic/plate-math";
import { PlateCounterRow } from "./PlateCounterRow";

/**
 * §7.3 Plate Calculator.
 *
 * "It shows the bar weight (defaulted from the exercise and editable per set)
 *  and a +/− count for every configured plate. The total updates live. **The set
 *  stores the full plate counts.**"
 *
 * Counts are per side. The solver is a convenience on top of the manual counters.
 */
export function PlateCalculatorSheet({
  open,
  onOpenChange,
  value,
  plateWeights,
  unit,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: PlateConfigLike;
  plateWeights: number[];
  unit: WeightUnit;
  onChange: (next: PlateConfig) => void;
}) {
  const [target, setTarget] = useState("");
  const [solved, setSolved] = useState(false);

  const perSide = countPlatesPerSide(value);
  const descending = [...new Set(plateWeights)].sort((a, b) => b - a);
  const mode: PlateMode = value.mode;

  const setCount = (plate: number, count: number) =>
    onChange(withPlateCount(value, plate, count) as PlateConfig);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Plate calculator"
        description={`Counts are per side. Mode: ${mode === "per_side" ? "per side" : "total"}.`}
      >
        <div className="space-y-5">
          <div className="rounded-card border border-hairline bg-raised p-3">
            <BarbellGraphic value={value} unit={unit} />
            <p className="mt-2 text-center text-xs text-muted">
              {perSide} plate{perSide === 1 ? "" : "s"} per side
            </p>
          </div>

          <Field label={`Bar weight (${unit})`} htmlFor="plate-bar">
            <Input
              selectOnFocus
              id="plate-bar"
              type="number"
              inputMode="decimal"
              step="0.5"
              min="0"
              value={String(value.bar)}
              onChange={(event) => {
                const parsed = Number.parseFloat(event.target.value);
                onChange({ ...value, bar: Number.isFinite(parsed) ? parsed : 0 });
              }}
            />
          </Field>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-muted">Plates per side</span>
            {descending.length === 0 ? (
              <p className="text-sm text-muted">
                No plates configured. Add some in Settings → Weight Plates.
              </p>
            ) : (
              <ul className="space-y-2">
                {descending.map((plate) => (
                  <PlateCounterRow
                    key={plate}
                    plate={plate}
                    count={value.plates[String(plate)] ?? 0}
                    unit={unit}
                    onChange={(next) => setCount(plate, next)}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2 rounded-card border border-hairline p-3">
            <Field
              label={`Solve for a target total (${unit})`}
              htmlFor="plate-target"
              hint={
                solved
                  ? "Counters updated to the closest achievable load."
                  : "Fills the counters with the heaviest plates that fit."
              }
            >
              <Input
                selectOnFocus
                id="plate-target"
                type="number"
                inputMode="decimal"
                step="5"
                min="0"
                value={target}
                placeholder="e.g. 225"
                onChange={(event) => {
                  setTarget(event.target.value);
                  setSolved(false);
                }}
              />
            </Field>
            <Button
              type="button"
              variant="outline"
              disabled={!target.trim() || descending.length === 0}
              onClick={() => {
                const parsed = Number.parseFloat(target);
                if (!Number.isFinite(parsed)) return;
                const solution = solvePlates(parsed, value.bar, descending, mode);
                onChange({ ...value, plates: solution.plates } as PlateConfig);
                setSolved(true);
              }}
            >
              <Wand2 aria-hidden className="h-4 w-4" />
              Solve
            </Button>
          </div>

          <Button type="button" className="w-full" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * §7.3 a visual barbell: stacked plate-colored plates on both sides, the bar and
 * the running total in the center. Updates live as counters change.
 */
function BarbellGraphic({ value, unit }: { value: PlateConfigLike; unit: WeightUnit }) {
  const plates = Object.entries(value.plates)
    .map(([weight, count]) => ({ weight: Number(weight), count }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.weight - a.weight);
  const total = computePlateTotal(value);

  const renderPlates = () =>
    plates.map((entry) =>
      Array.from({ length: entry.count }).map((_, index) => (
        <span
          key={`${entry.weight}-${index}`}
          className="h-12 shrink-0 rounded-[3px]"
          style={{
            width: `${Math.max(4, Math.round(entry.weight / 5))}px`,
            backgroundColor: plateColor(entry.weight),
          }}
        />
      )),
    );

  return (
    <div className="flex items-center justify-center gap-1 overflow-x-auto py-1">
      <span className="flex items-center gap-[1px]">{renderPlates()}</span>
      <span className="h-2.5 w-14 shrink-0 rounded-full bg-muted" />
      <span className="tnum shrink-0 font-display text-xl font-bold">
        {formatWeightValue(total, unit)} {unit}
      </span>
      <span className="h-2.5 w-14 shrink-0 rounded-full bg-muted" />
      <span className="flex items-center gap-[1px]">{renderPlates()}</span>
    </div>
  );
}

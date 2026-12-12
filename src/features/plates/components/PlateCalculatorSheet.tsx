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
 *
 * v5: this is the one rich moment on the screen. Plates are drawn at their real
 * bumper colours and their real diameters, stacked heaviest-first out from the
 * bar, so the picture is the load and not a decoration.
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
          <div className="rounded-card border border-hairline bg-card p-4">
            <BarbellGraphic value={value} unit={unit} />
            <p className="mt-3 text-center text-xs text-muted">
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
            <span className="block text-xs text-muted">Plates per side</span>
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

          <div className="space-y-3 rounded-card border border-hairline p-4">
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
              <Wand2 aria-hidden className="h-4 w-4" strokeWidth={1.5} />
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

/** A bumper plate's real diameter, scaled to pixels (45 lb is the biggest). */
function plateHeight(weight: number): number {
  if (weight >= 45) return 52;
  if (weight >= 35) return 48;
  if (weight >= 25) return 42;
  if (weight >= 20) return 40;
  if (weight >= 15) return 34;
  if (weight >= 10) return 30;
  if (weight >= 5) return 22;
  return 18;
}

/**
 * §7.3 a visual barbell: the loaded plates on both sides, heaviest nearest the
 * bar, at their real colours and diameters, with the running total in the middle.
 */
function BarbellGraphic({ value, unit }: { value: PlateConfigLike; unit: WeightUnit }) {
  const plates = Object.entries(value.plates)
    .map(([weight, count]) => ({ weight: Number(weight), count }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.weight - a.weight);
  const total = computePlateTotal(value);

  const plateSpans = plates.flatMap((entry) =>
    Array.from({ length: entry.count }).map((_, index) => (
      <span
        key={`${entry.weight}-${index}`}
        className="shrink-0 rounded-[2px]"
        style={{
          width: "6px",
          height: `${plateHeight(entry.weight)}px`,
          backgroundColor: plateColor(entry.weight),
        }}
      />
    )),
  );

  return (
    <div className="flex items-center justify-center gap-1.5 overflow-x-auto py-2">
      {/* Left side: mirrored, so the heaviest plate still sits nearest the bar. */}
      <span aria-hidden className="flex items-center gap-[2px]">
        {[...plateSpans].reverse()}
      </span>
      <span aria-hidden className="h-2 w-1.5 shrink-0 rounded-[1px] bg-muted" />
      <span aria-hidden className="h-1 w-12 shrink-0 rounded-full bg-muted" />
      <span className="tnum shrink-0 px-1 font-mono text-lg font-medium">
        {formatWeightValue(total, unit)} {unit}
      </span>
      <span aria-hidden className="h-1 w-12 shrink-0 rounded-full bg-muted" />
      <span aria-hidden className="h-2 w-1.5 shrink-0 rounded-[1px] bg-muted" />
      <span aria-hidden className="flex items-center gap-[2px]">
        {plateSpans}
      </span>
    </div>
  );
}

"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { ConfirmSheet } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { plateColor } from "@/lib/theme";
import { createPlate, deletePlate, listPlates } from "../repo";
import type { Plate, WeightUnit } from "@/lib/db-types";

const UNITS: WeightUnit[] = ["lbs", "kg"];

/**
 * §7.9 Weight Plates.
 *
 * Plates carry their own unit (AD-7), and the list is sorted heaviest first
 * because that is the order a lifter loads them.
 */
export function PlatesSettings() {
  const { show } = useToast();
  const plates = useLiveQuery(() => listPlates(), []);
  const [weight, setWeight] = useState("");
  const [unit, setUnit] = useState<WeightUnit>("lbs");
  const [busy, setBusy] = useState(false);
  // A plate delete is always confirmed, so an accidental tap can be cancelled.
  const [pendingDelete, setPendingDelete] = useState<Plate | null>(null);

  const add = async () => {
    const parsed = Number.parseFloat(weight);
    if (!Number.isFinite(parsed)) {
      show({ title: "Enter a plate weight", tone: "error" });
      return;
    }
    setBusy(true);
    try {
      await createPlate(parsed, unit);
      setWeight("");
      show({ title: `${parsed} ${unit} plate added` });
    } catch (error) {
      show({
        title: "Could not add plate",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  if (!plates) return <Skeleton className="h-32 w-full" />;

  return (
    <div className="space-y-4">
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <div className="min-w-0 flex-1">
          <label className="mb-1 block text-xs text-muted" htmlFor="plate-weight">
            Plate weight
          </label>
          <Input
            selectOnFocus
            id="plate-weight"
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
          />
        </div>
        <div className="w-28">
          <label className="mb-1 block text-xs text-muted" htmlFor="plate-unit">
            Unit
          </label>
          <select
            id="plate-unit"
            value={unit}
            onChange={(event) => setUnit(event.target.value as WeightUnit)}
            className="min-h-12 w-full rounded-control border border-hairline bg-card px-3 text-sm text-fg"
          >
            {UNITS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={busy || !weight.trim()}>
          <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          Add
        </Button>
      </form>

      {plates.length === 0 ? (
        <EmptyState
          title="No plates configured"
          description="The plate calculator uses this list to work out loadable combinations."
        />
      ) : (
        <ul className="divide-y divide-hairline rounded-card border border-hairline">
          {plates.map((plate) => (
            <li key={plate.id} className="flex items-center gap-2 px-2 py-1.5">
              <span
                aria-hidden
                className="h-5 w-1.5 shrink-0 rounded-[2px]"
                style={{ backgroundColor: plateColor(plate.weight) }}
              />
              <span className="tnum min-w-0 flex-1 font-mono text-sm">
                {plate.weight} {plate.unit}
              </span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete ${plate.weight} ${plate.unit} plate`}
                onClick={() => setPendingDelete(plate)}
              >
                <Trash2 aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {pendingDelete && (
        <ConfirmSheet
          open={pendingDelete !== null}
          onOpenChange={(open) => {
            if (!open) setPendingDelete(null);
          }}
          title={`Delete the ${pendingDelete.weight} ${pendingDelete.unit} plate?`}
          message="The plate calculator will stop using this plate. Past sets keep their weight."
          confirmLabel="Delete plate"
          onConfirm={() => void deletePlate(pendingDelete.id)}
        />
      )}
    </div>
  );
}

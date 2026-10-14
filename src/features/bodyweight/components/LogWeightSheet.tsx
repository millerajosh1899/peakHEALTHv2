"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { logBodyWeight } from "@/features/bodyweight";
import { useProfile } from "@/features/profile";
import type { WeightUnit } from "@/lib/db-types";
import { fromDisplayWeight, toDisplayWeight } from "@/lib/units";

/**
 * §7.1: "Tapping Body Weight opens a quick 'Log weight' sheet."
 *
 * The field is in the user's display unit and converted to the canonical lbs on
 * save (AD-7).
 */
export function LogWeightSheet({
  open,
  onOpenChange,
  latestWeightLbs,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-fills the field so a small daily change is a one-tap edit. */
  latestWeightLbs?: number;
}) {
  const { show } = useToast();
  const profile = useProfile();
  const unit: WeightUnit = profile?.weight_unit ?? "lbs";

  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const placeholder =
    latestWeightLbs === undefined
      ? unit === "kg"
        ? "80.0"
        : "180"
      : String(toDisplayWeight(latestWeightLbs, unit));

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) setValue("");
        onOpenChange(next);
      }}
    >
      <SheetContent title="Log body weight" description="Stored on this device.">
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const display = Number.parseFloat(value);
            if (!Number.isFinite(display) || display <= 0) {
              show({ title: "Enter a weight", tone: "error" });
              return;
            }

            setBusy(true);
            try {
              await logBodyWeight(fromDisplayWeight(display, unit));
              show({ title: `Logged ${display} ${unit}` });
              onOpenChange(false);
            } catch (error) {
              show({
                title: "Could not log weight",
                description: error instanceof Error ? error.message : "Unknown error",
                tone: "error",
              });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={`Weight (${unit})`} htmlFor="log-weight">
            <Input
              selectOnFocus
              id="log-weight"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={value}
              placeholder={placeholder}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>

          <Button type="submit" className="w-full" disabled={busy || !value.trim()}>
            Save weight
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

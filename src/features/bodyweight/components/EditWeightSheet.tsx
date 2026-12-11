"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useProfile } from "@/features/profile";
import { localDayKey, parseDayKey } from "@/lib/dates";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeightValue, fromDisplayWeight, toDisplayWeight } from "@/lib/units";
import { updateBodyWeight } from "../repo";

/** One weigh-in, as the A8 table passes it in. */
export interface EditableWeight {
  id: string;
  measuredAt: string;
  weight: number;
}

/**
 * §7.8 A8: fix a logged weigh-in. The weight is edited in the profile's unit and
 * stored in lbs (AD-7). The date can move too; the time of day is kept, so the
 * entry stays in the order it was logged.
 */
export function EditWeightSheet({
  entry,
  open,
  onOpenChange,
}: {
  entry: EditableWeight;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { show } = useToast();
  const profile = useProfile();
  const unit: WeightUnit = profile?.weight_unit ?? "lbs";

  const [day, setDay] = useState(() => localDayKey(entry.measuredAt));
  const [value, setValue] = useState(() =>
    formatWeightValue(toDisplayWeight(entry.weight, unit), unit),
  );
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const display = Number.parseFloat(value);
    if (!Number.isFinite(display) || display <= 0) {
      show({ title: "Enter a weight greater than zero", tone: "error" });
      return;
    }

    setBusy(true);
    try {
      await updateBodyWeight(entry.id, {
        weight: Math.round(fromDisplayWeight(display, unit) * 100) / 100,
        measured_at: withDay(entry.measuredAt, day),
      });
      show({ title: "Weigh-in updated" });
      onOpenChange(false);
    } catch (error) {
      show({
        title: "Could not update the weigh-in",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Edit weigh-in" description="Stored on this device.">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Date" htmlFor="edit-weight-date">
            <Input
              id="edit-weight-date"
              type="date"
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          </Field>

          <Field label={`Weight (${unit})`} htmlFor="edit-weight-value">
            <Input
              selectOnFocus
              id="edit-weight-value"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>

          <Button type="submit" className="w-full" disabled={busy || !value.trim()}>
            Save changes
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** The same instant moved to `day`, keeping its local time of day. */
function withDay(iso: string, day: string): string {
  if (!day) return iso;
  const original = new Date(iso);
  const next = parseDayKey(day);
  next.setHours(
    original.getHours(),
    original.getMinutes(),
    original.getSeconds(),
    original.getMilliseconds(),
  );
  return next.toISOString();
}

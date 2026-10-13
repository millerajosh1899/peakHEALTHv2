"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import type { MultiSelectOption } from "@/components/ui/MultiSelect";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import type { Split, SplitDay } from "@/lib/db-types";
import { splitFormSchema } from "@/lib/zod-schemas";
import type { SplitDayInput } from "../repo";
import { SplitDayRow, type DraftDay } from "./SplitDayRow";

function toDrafts(days: SplitDay[]): DraftDay[] {
  return days.map((day) => ({
    key: day.id,
    id: day.id,
    name: day.name,
    muscle_group_ids: day.muscle_group_ids,
  }));
}

/**
 * §7.9 Workout Splits editor: an ordered list of days.
 *
 * Reordering is available by dragging **and** by up/down buttons, so it works
 * with a mouse and with a keyboard or screen reader.
 */
export function SplitEditor({
  open,
  onOpenChange,
  split,
  initialDays,
  muscleGroupOptions,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  split?: Split;
  initialDays: SplitDay[];
  muscleGroupOptions: MultiSelectOption[];
  onSave: (name: string, days: SplitDayInput[]) => Promise<unknown>;
}) {
  const [name, setName] = useState(split?.name ?? "");
  const [days, setDays] = useState<DraftDay[]>(() =>
    split ? toDrafts(initialDays) : [{ key: "new-0", name: "", muscle_group_ids: [] }],
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= days.length) return;
    setDays((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const dropAt = (index: number) => {
    if (dragIndex === null || dragIndex === index) return;
    setDays((current) => {
      const next = [...current];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(index, 0, moved);
      return next;
    });
    setDragIndex(null);
  };

  const submit = async () => {
    const parsed = splitFormSchema.safeParse({
      name,
      days: days.map((day) => ({
        name: day.name,
        muscle_group_ids: day.muscle_group_ids,
      })),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onSave(
        parsed.data.name,
        days.map((day) => ({
          id: day.id,
          name: day.name,
          muscle_group_ids: day.muscle_group_ids,
        })),
      );
      onOpenChange(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save split");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={split ? "Edit split" : "New split"}
        description="Days run in this order. The next day is suggested on the dashboard."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Field label="Split name" htmlFor="split-name">
            <Input
              id="split-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Upper / Lower"
            />
          </Field>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-muted">Days (in order)</span>

            <ul className="space-y-2">
              {days.map((day, index) => (
                <SplitDayRow
                  key={day.key}
                  day={day}
                  index={index}
                  total={days.length}
                  muscleGroupOptions={muscleGroupOptions}
                  onNameChange={(value) =>
                    setDays((current) =>
                      current.map((item, i) => (i === index ? { ...item, name: value } : item)),
                    )
                  }
                  onMusclesChange={(next) =>
                    setDays((current) =>
                      current.map((item, i) =>
                        i === index ? { ...item, muscle_group_ids: next } : item,
                      ),
                    )
                  }
                  onMoveUp={() => move(index, -1)}
                  onMoveDown={() => move(index, 1)}
                  onRemove={() => setDays((current) => current.filter((_, i) => i !== index))}
                  onDragStart={() => setDragIndex(index)}
                  onDrop={() => dropAt(index)}
                />
              ))}
            </ul>

            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setDays((current) => [
                  ...current,
                  {
                    key: `new-${current.length}-${Date.now()}`,
                    name: "",
                    muscle_group_ids: [],
                  },
                ])
              }
            >
              <Plus aria-hidden className="h-4 w-4" />
              Add day
            </Button>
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
              {split ? "Save changes" : "Create split"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
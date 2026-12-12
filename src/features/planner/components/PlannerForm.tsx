"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { Field, Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import type { PlanRequest } from "@/lib/sync/apiTypes";
import { BUILDING_NOTICE } from "../logic/errors";
import {
  ENERGY_OPTIONS,
  FOCUS_OPTIONS,
  MAX_MINUTES,
  MAX_NOTE_LENGTH,
  MIN_MINUTES,
  MINUTE_CHOICES,
  PATTERN_OPTIONS,
  PATTERN_PREFIX,
  avoidedValues,
  clampMinutes,
} from "../logic/request";

/**
 * A choice chip, matching the start-workout focus buttons.
 *
 * v5: a 10px control on the hairline, and the chosen one lifts onto the raised
 * surface. The accent is not spent on three chip rows.
 */
function ChoiceChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-control border px-3 text-sm transition-colors duration-[120ms] ease-out-soft",
        selected
          ? "border-hairline bg-raised font-medium text-fg"
          : "border-hairline bg-transparent text-muted hover:bg-raised hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}

/**
 * P4.2: the planner request form at the top of the Planner sub-tab.
 *
 * The form never invents a number: it collects what the athlete wants and sends
 * it. Build is disabled while the other sub-tab holds the AI lock, while this
 * request is in flight, and when the device is offline.
 */
export function PlannerForm({
  value,
  exercises,
  busy,
  blocked,
  blockedNotice,
  offline,
  onChange,
  onSubmit,
}: {
  value: PlanRequest;
  exercises: Array<{ id: string; name: string }>;
  busy: boolean;
  /** The other sub-tab holds the shared AI lock. */
  blocked: boolean;
  blockedNotice: string | null;
  offline: boolean;
  onChange: (next: PlanRequest) => void;
  onSubmit: () => void;
}) {
  const other = !(MINUTE_CHOICES as readonly number[]).includes(value.minutes);
  const [otherOpen, setOtherOpen] = useState(other);

  // The multi-select works in ids; patterns carry a prefix so one option list
  // can hold both movement patterns and this athlete's exercises.
  const selected = value.avoid.map((item) =>
    /^[0-9a-f-]{36}$/i.test(item) ? item : `${PATTERN_PREFIX}${item}`,
  );
  const avoidOptions = [
    ...PATTERN_OPTIONS,
    ...exercises.map((exercise) => ({ id: exercise.id, label: exercise.name })),
  ];

  const disabled = busy || blocked || offline;

  return (
    <Card className="p-4 md:p-5">
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) onSubmit();
        }}
      >
        <fieldset>
          <legend className="text-xs text-muted">Time in minutes</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {MINUTE_CHOICES.map((minutes) => (
              <ChoiceChip
                key={minutes}
                label={`${minutes}`}
                selected={!otherOpen && value.minutes === minutes}
                onClick={() => {
                  setOtherOpen(false);
                  onChange({ ...value, minutes });
                }}
              />
            ))}
            <ChoiceChip label="Other" selected={otherOpen} onClick={() => setOtherOpen(true)} />
          </div>
          {otherOpen && (
            <div className="mt-2 flex items-center gap-2">
              <label htmlFor="planner-minutes" className="sr-only">
                Minutes
              </label>
              <Input
                id="planner-minutes"
                type="number"
                inputMode="numeric"
                min={MIN_MINUTES}
                max={MAX_MINUTES}
                selectOnFocus
                value={value.minutes}
                onChange={(event) =>
                  onChange({ ...value, minutes: clampMinutes(Number(event.target.value)) })
                }
                className="w-24"
              />
              <span className="text-xs text-muted">
                {MIN_MINUTES}–{MAX_MINUTES} min
              </span>
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="text-xs text-muted">Focus</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {FOCUS_OPTIONS.map((option) => (
              <ChoiceChip
                key={option.value}
                label={option.label}
                selected={value.focus === option.value}
                onClick={() => onChange({ ...value, focus: option.value })}
              />
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs text-muted">Energy</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {ENERGY_OPTIONS.map((option) => (
              <ChoiceChip
                key={option.value}
                label={option.label}
                selected={value.energy === option.value}
                onClick={() => onChange({ ...value, energy: option.value })}
              />
            ))}
          </div>
        </fieldset>

        <Field label="Avoid (optional)" htmlFor="planner-avoid">
          <MultiSelect
            id="planner-avoid"
            options={avoidOptions}
            selected={selected}
            searchable
            placeholder="Nothing to avoid"
            emptyLabel="No exercises yet"
            onChange={(next) => onChange({ ...value, avoid: avoidedValues(next) })}
          />
        </Field>

        <Field label="Note (optional)" htmlFor="planner-note">
          <Input
            id="planner-note"
            value={value.note ?? ""}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="e.g. gym is busy, no barbell"
            onChange={(event) => onChange({ ...value, note: event.target.value })}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={disabled}>
          {busy ? "Building…" : "Build plan"}
        </Button>

        <p aria-live="polite" className="min-h-4 text-xs text-muted">
          {busy
            ? BUILDING_NOTICE
            : blocked && blockedNotice
              ? blockedNotice
              : offline
                ? "Planning needs a connection. You can still start a workout manually."
                : ""}
        </p>
      </form>
    </Card>
  );
}

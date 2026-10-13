"use client";

import { Field, Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { RANGE_PRESETS, type RangePreset } from "../logic/date-range";
import type { SectionState } from "../useSectionState";

/** §7.8: "Date range presets: 4W, 12W, 6M, YTD, 1Y, All, Custom." */
export function DateRangeControl({
  state,
  onChange,
}: {
  state: SectionState;
  onChange: (patch: Partial<SectionState>) => void;
}) {
  return (
    <>
      <fieldset>
        <legend className="text-xs font-medium text-muted">Date range</legend>
        <div className="mt-1 flex flex-wrap gap-1">
          {RANGE_PRESETS.map((preset: RangePreset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={state.preset === preset}
              onClick={() => onChange({ preset, from: null, to: null })}
              className={cn(
                "min-h-9 rounded-full border px-3 text-xs font-medium",
                state.preset === preset
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-hairline text-muted hover:text-fg",
              )}
            >
              {preset}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={state.preset === "Custom"}
            onClick={() => onChange({ preset: "Custom" })}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs font-medium",
              state.preset === "Custom"
                ? "border-accent bg-accent-soft text-accent"
                : "border-hairline text-muted hover:text-fg",
            )}
          >
            Custom
          </button>
        </div>
      </fieldset>

      {state.preset === "Custom" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" htmlFor="range-from">
            <Input
              id="range-from"
              type="date"
              value={state.from ?? ""}
              onChange={(event) => onChange({ from: event.target.value || null })}
            />
          </Field>
          <Field label="To" htmlFor="range-to">
            <Input
              id="range-to"
              type="date"
              value={state.to ?? ""}
              onChange={(event) => onChange({ to: event.target.value || null })}
            />
          </Field>
        </div>
      )}
    </>
  );
}

/** §7.8 A5: grain selector for the macro trend dashboards. */
export function GrainControl({
  state,
  onChange,
}: {
  state: SectionState;
  onChange: (patch: Partial<SectionState>) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-muted">Grain</legend>
      <div className="mt-1 flex gap-1">
        {(["week", "month", "year"] as const).map((grain) => (
          <button
            key={grain}
            type="button"
            aria-pressed={state.grain === grain}
            onClick={() => onChange({ grain })}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs font-medium capitalize",
              state.grain === grain
                ? "border-accent bg-accent-soft text-accent"
                : "border-hairline text-muted hover:text-fg",
            )}
          >
            {grain}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

"use client";

import { Field, Input } from "@/components/ui/Input";
import { RANGE_PRESETS, type RangePreset } from "../logic/date-range";
import type { SectionState } from "../useSectionState";
import { PresetButton } from "./PresetButton";

/** §7.8: "Date range presets: 4W, 12W, 6M, YTD, 1Y, All, Custom." */
export function DateRangeControl({
  state,
  onChange,
}: {
  state: SectionState;
  onChange: (patch: Partial<SectionState>) => void;
}) {
  return (
    <div>
      <fieldset>
        <legend className="text-xs text-muted">Date range</legend>
        <div className="mt-2 flex flex-wrap gap-1">
          {RANGE_PRESETS.map((preset: RangePreset) => (
            <PresetButton
              key={preset}
              active={state.preset === preset}
              onClick={() => onChange({ preset, from: null, to: null })}
            >
              {preset}
            </PresetButton>
          ))}
          <PresetButton
            active={state.preset === "Custom"}
            onClick={() => onChange({ preset: "Custom" })}
          >
            Custom
          </PresetButton>
        </div>
      </fieldset>

      {state.preset === "Custom" && (
        <div className="mt-3 grid grid-cols-2 gap-3">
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
    </div>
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
      <legend className="text-xs text-muted">Grain</legend>
      <div className="mt-2 flex gap-1">
        {(["week", "month", "year"] as const).map((grain) => (
          <PresetButton
            key={grain}
            active={state.grain === grain}
            onClick={() => onChange({ grain })}
          >
            {grain}
          </PresetButton>
        ))}
      </div>
    </fieldset>
  );
}

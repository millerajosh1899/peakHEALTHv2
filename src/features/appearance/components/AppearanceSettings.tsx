"use client";

import { Check } from "lucide-react";
import { useProfile } from "@/features/profile";
import { setAccent, setNavOrientation, setThemeMode, setWeightUnit } from "../repo";
import {
  ACCENT_PRESETS,
  NAV_ORIENTATIONS,
  THEME_MODES,
  WEIGHT_UNITS,
  type AccentName,
  type NavOrientation,
  type ThemeMode,
} from "../types";
import { cn } from "@/lib/cn";

const MODE_LABELS: Record<ThemeMode, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

const NAV_LABELS: Record<NavOrientation, string> = {
  side: "Side",
  bottom: "Bottom",
};

/**
 * §7.9 Appearance.
 *
 * The accent swatches drive every accent in the app — including charts — through
 * the CSS variables in `styles/tokens.css`, so no component needs to know which
 * accent is active (§11).
 */
export function AppearanceSettings() {
  const profile = useProfile();

  return (
    <div className="space-y-6">
      <SegmentedRow
        legend="Theme"
        options={THEME_MODES.map((mode) => ({ value: mode, label: MODE_LABELS[mode] }))}
        selected={profile?.theme_mode}
        onSelect={(value) => void setThemeMode(value)}
      />

      <SegmentedRow
        legend="Menu orientation"
        hint="Side rail is the default on wide screens until you choose."
        options={NAV_ORIENTATIONS.map((nav) => ({ value: nav, label: NAV_LABELS[nav] }))}
        selected={profile?.nav_orientation}
        onSelect={(value) => void setNavOrientation(value)}
      />

      <fieldset>
        <legend className="text-xs font-medium text-muted">Accent color</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {ACCENT_PRESETS.map((accent) => (
            <button
              key={accent}
              type="button"
              aria-label={accent}
              aria-pressed={profile?.accent === accent}
              onClick={() => void setAccent(accent as AccentName)}
              // The swatch previews the accent via a scoped data attribute, so
              // the token layer resolves the right color for this button only.
              data-accent={accent}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full border-2",
                profile?.accent === accent ? "border-fg" : "border-transparent",
              )}
              style={{ backgroundColor: "var(--accent)" }}
            >
              {profile?.accent === accent && (
                <Check aria-hidden className="h-5 w-5" style={{ color: "var(--accent-fg)" }} />
              )}
            </button>
          ))}
        </div>
      </fieldset>

      <SegmentedRow
        legend="Weight unit"
        hint="Weights are stored in lbs; this only changes how they are displayed."
        options={WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }))}
        selected={profile?.weight_unit}
        onSelect={(value) => void setWeightUnit(value)}
      />
    </div>
  );
}

/** A labelled set of mutually exclusive buttons, sized for thumbs (§6). */
function SegmentedRow<T extends string>({
  legend,
  hint,
  options,
  selected,
  onSelect,
}: {
  legend: string;
  hint?: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  selected: T | undefined;
  onSelect: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-muted">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected === option.value}
            onClick={() => onSelect(option.value)}
            className={cn(
              "min-h-11 rounded-card border px-4 text-sm font-medium capitalize",
              selected === option.value
                ? "border-accent bg-accent-soft text-accent"
                : "border-hairline text-fg hover:bg-raised",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}

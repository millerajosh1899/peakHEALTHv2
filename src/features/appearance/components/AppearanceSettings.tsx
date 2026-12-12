"use client";

import { Check } from "lucide-react";
import { useProfile } from "@/features/profile";
import { Switch } from "@/components/ui/Switch";
import { setAccent, setNavOrientation, setThemeMode, setWeightUnit } from "../repo";
import { setCoachEnabled, useCoachEnabled } from "../coachSwitch";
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
import { ACCENT_BASES, onAccentFor } from "@/lib/theme";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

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
 *
 * v5: the swatches keep their real colours, because that is the information, but
 * a selected swatch is a hairline ring and a check, not a glow.
 */
export function AppearanceSettings() {
  const profile = useProfile();
  const coachEnabled = useCoachEnabled();

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-xs text-muted">Theme</legend>
        <SegmentedControl
          className="mt-2"
          options={THEME_MODES.map((mode) => ({ value: mode, label: MODE_LABELS[mode] }))}
          selected={profile?.theme_mode}
          onSelect={(value) => void setThemeMode(value)}
        />
      </fieldset>

      <fieldset>
        <legend className="text-xs text-muted">Navigation</legend>
        <SegmentedControl
          className="mt-2"
          options={NAV_ORIENTATIONS.map((nav) => ({ value: nav, label: NAV_LABELS[nav] }))}
          selected={profile?.nav_orientation}
          onSelect={(value) => void setNavOrientation(value)}
        />
        <p className="mt-2 text-xs text-muted">
          Wide screens use the side rail until you choose here.
        </p>
        <OrientationPreview orientation={profile?.nav_orientation} />
      </fieldset>

      <fieldset>
        <legend className="text-xs text-muted">Coach and Planner</legend>
        <div className="mt-2 flex items-center justify-between gap-3">
          <label htmlFor="coach-enabled" className="text-sm">
            Show Coach and Planner
          </label>
          <Switch
            id="coach-enabled"
            checked={coachEnabled}
            onCheckedChange={(value) => void setCoachEnabled(value)}
          />
        </div>
        <p className="mt-2 text-xs text-muted">
          Coach and the workout planner need your server. Turn this off to hide their tab.
        </p>
      </fieldset>

      <fieldset>
        <legend className="text-xs text-muted">Accent color</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {ACCENT_PRESETS.map((accent) => {
            const selected = profile?.accent === accent;
            return (
              <button
                key={accent}
                type="button"
                aria-label={accent}
                aria-pressed={selected}
                onClick={() => void setAccent(accent as AccentName)}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-control border-2 transition-colors duration-[120ms] ease-out-soft",
                  selected ? "border-fg" : "border-transparent hover:border-hairline",
                )}
                style={{ backgroundColor: ACCENT_BASES[accent] }}
              >
                {selected && (
                  <Check
                    aria-hidden
                    className="h-4 w-4"
                    strokeWidth={1.5}
                    style={{ color: onAccentFor(accent) }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-xs text-muted">Weight unit</legend>
        <SegmentedControl
          className="mt-2"
          options={WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }))}
          selected={profile?.weight_unit}
          onSelect={(value) => void setWeightUnit(value)}
        />
        <p className="mt-2 text-xs text-muted">
          Weights are stored in lbs; this only changes how they are displayed.
        </p>
      </fieldset>
    </div>
  );
}

/**
 * A schematic of the app shell for the chosen navigation (§7.9).
 *
 * v5: hairlines and one accent tick, in the same place the real nav puts it.
 */
function OrientationPreview({ orientation }: { orientation: NavOrientation | undefined }) {
  const isSide = orientation === "side";
  return (
    <div
      aria-hidden
      className="relative mt-3 h-28 overflow-hidden rounded-control border border-hairline bg-bg p-2"
    >
      {isSide ? (
        <div className="flex h-full gap-2">
          <div className="flex w-1/4 flex-col gap-1 rounded-tag border border-hairline bg-card p-1.5">
            <div className="flex items-center gap-1">
              <span className="h-2 w-0.5 rounded-full bg-accent" />
              <span className="h-2 flex-1 rounded-sm bg-raised" />
            </div>
            <div className="h-2 w-2/3 rounded-sm bg-raised" />
            <div className="h-2 w-2/3 rounded-sm bg-raised" />
            <div className="h-2 w-2/3 rounded-sm bg-raised" />
          </div>
          <div className="flex-1 space-y-2 rounded-tag border border-hairline bg-card p-2">
            <div className="h-2 w-1/2 rounded-sm bg-raised" />
            <div className="h-2 w-2/3 rounded-sm bg-raised" />
            <div className="h-2 w-1/3 rounded-sm bg-raised" />
          </div>
        </div>
      ) : (
        <>
          <div className="h-full space-y-2 rounded-tag border border-hairline bg-card p-2">
            <div className="h-2 w-1/2 rounded-sm bg-raised" />
            <div className="h-2 w-2/3 rounded-sm bg-raised" />
          </div>
          <div className="absolute inset-x-2 bottom-2 flex h-7 items-center justify-around gap-1 rounded-tag border border-hairline bg-card px-2">
            <div className="flex flex-col items-center gap-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              <span className="h-1 w-4 rounded-sm bg-raised" />
            </div>
            <div className="h-2 w-5 rounded-sm bg-raised" />
            <div className="h-2 w-5 rounded-sm bg-raised" />
            <div className="h-2 w-5 rounded-sm bg-raised" />
          </div>
        </>
      )}
    </div>
  );
}

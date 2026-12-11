"use client";

import { useCallback, useMemo } from "react";
import type { AnalyticsView } from "@/components/ui/ViewToggle";
import { useLocalStorageJson } from "@/lib/use-local-storage-json";
import type { RangePreset } from "./logic/date-range";

/**
 * §7.8: "Filters persist per section in `localStorage`."
 *
 * Every dashboard owns an independent slice of state keyed by its section id, so
 * changing A3's date range never disturbs A1's.
 */
export interface SectionState {
  view: AnalyticsView;
  preset: RangePreset;
  /** Explicit bounds, used when `preset === "Custom"`. */
  from: string | null;
  to: string | null;
  gymId: string | null;
  splitDayId: string | null;
  exerciseId: string | null;
  muscleGroupId: string | null;
  equipmentId: string | null;
  setTypeId: string | null;
  /** A5's grain. */
  grain: "week" | "month" | "year";
  /** A8's line: the weigh-ins themselves, or their 7-day average. */
  bodyWeightMode: "actual" | "average";
}

const DEFAULTS: SectionState = {
  view: "chart",
  preset: "12W",
  from: null,
  to: null,
  gymId: null,
  splitDayId: null,
  exerciseId: null,
  muscleGroupId: null,
  equipmentId: null,
  setTypeId: null,
  grain: "week",
  bodyWeightMode: "actual",
};

const storageKey = (sectionId: string) => `peakhealth.analytics.${sectionId}`;

export function useSectionState(sectionId: string): [
  SectionState,
  (patch: Partial<SectionState>) => void,
] {
  const [stored, setStored] = useLocalStorageJson<SectionState>(
    storageKey(sectionId),
    DEFAULTS,
  );

  // Merge over the defaults so a value added in a later version is never
  // `undefined` for someone with an older entry in localStorage.
  const state: SectionState = useMemo(() => ({ ...DEFAULTS, ...stored }), [stored]);

  const update = useCallback(
    (patch: Partial<SectionState>) => setStored({ ...state, ...patch }),
    [setStored, state],
  );

  return [state, update];
}

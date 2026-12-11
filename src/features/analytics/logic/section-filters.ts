/**
 * Turn a dashboard's persisted section state into the shared filter shape.
 *
 * Pure: the caller supplies today's local day key, so nothing here reads a clock.
 */
import { EMPTY_ANALYTICS_FILTERS, type AnalyticsFilters } from "./flatten";
import { presetRange, type DayRange } from "./date-range";
import type { SectionState } from "../useSectionState";

/**
 * The day range a section's filters describe.
 *
 * "Custom" uses the explicit bounds; every preset resolves from today. Shared
 * with the body-weight dashboards, which filter body_weights rather than sets.
 */
export function sectionRange(state: SectionState, today: string): DayRange {
  return state.preset === "Custom"
    ? { from: state.from, to: state.to }
    : presetRange(state.preset, today);
}

export function toAnalyticsFilters(
  state: SectionState,
  today: string,
): AnalyticsFilters {
  const range = sectionRange(state, today);

  return {
    ...EMPTY_ANALYTICS_FILTERS,
    from: range.from,
    to: range.to,
    gymId: state.gymId,
    splitDayId: state.splitDayId,
    exerciseId: state.exerciseId,
    muscleGroupId: state.muscleGroupId,
    equipmentId: state.equipmentId,
    setTypeId: state.setTypeId,
  };
}

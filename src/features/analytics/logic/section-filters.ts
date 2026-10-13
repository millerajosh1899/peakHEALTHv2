/**
 * Turn a dashboard's persisted section state into the shared filter shape.
 *
 * Pure: the caller supplies today's local day key, so nothing here reads a clock.
 */
import { EMPTY_ANALYTICS_FILTERS, type AnalyticsFilters } from "./flatten";
import { presetRange } from "./date-range";
import type { SectionState } from "../useSectionState";

export function toAnalyticsFilters(
  state: SectionState,
  today: string,
): AnalyticsFilters {
  // "Custom" uses the explicit bounds; every preset resolves from today.
  const range =
    state.preset === "Custom"
      ? { from: state.from, to: state.to }
      : presetRange(state.preset, today);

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

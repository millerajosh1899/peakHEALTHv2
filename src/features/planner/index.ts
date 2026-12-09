/**
 * Planner P4: the Coach tab's Planner sub-tab.
 *
 * The feature is self-contained: the request form, the preview, the swap picker
 * and the draft. The workout it starts is created by `@/features/workout`.
 */
export { PlannerPanel } from "./components/PlannerPanel";
export { usePlannerEnabled, type PlannerClientFactory } from "./usePlannerEnabled";
export {
  COACH_BUSY_NOTICE,
  PLANNER_BUSY_NOTICE,
  OFFLINE_NOTICE,
  plannerErrorText,
} from "./logic/errors";
export {
  DEFAULT_REQUEST,
  MINUTE_CHOICES,
  FOCUS_OPTIONS,
  ENERGY_OPTIONS,
  MOVEMENT_PATTERNS,
  readLastRequest,
  requestForSubmit,
  requestSummary,
  sanitiseRequest,
  writeLastRequest,
} from "./logic/request";
export type { PlanRequest } from "@/lib/sync/apiTypes";

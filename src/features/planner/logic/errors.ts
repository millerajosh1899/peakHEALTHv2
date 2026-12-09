/**
 * Planner P4.2/P4.3: the copy for a failed request.
 *
 * `ai_busy` is not here: it becomes the shared busy notice, not an error line.
 * `unauthorized` is the screen's connect state and never reaches these strings.
 */
import type { ApiError } from "@/lib/sync/serverClient";

export const OFFLINE_NOTICE =
  "Planning needs a connection. You can still start a workout manually.";

export const COACH_BUSY_NOTICE =
  "Coach is answering — you can build a plan when it finishes.";

export const PLANNER_BUSY_NOTICE =
  "Building your plan — you can chat when it's done.";

export const BUILDING_NOTICE = "Building your plan... this can take up to a minute.";

/** The message for a failed plan request. */
export function plannerErrorText(error: ApiError): string {
  switch (error.kind) {
    case "offline":
      return OFFLINE_NOTICE;
    case "planner_limit":
      return "You've reached today's plan limit. Try again tomorrow.";
    case "planner_disabled":
      return "Planning is turned off on your server.";
    case "not_enough_data":
      // The brief: show the server's own message, it knows what is missing.
      return error.message || "Not enough history to build a plan yet.";
    case "timeout":
      return "The plan is taking too long. Try again.";
    default:
      return "Could not build a plan right now. Try again.";
  }
}

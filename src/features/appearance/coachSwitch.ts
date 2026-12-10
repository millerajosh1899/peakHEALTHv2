"use client";

/**
 * §7.9: the one switch for Coach and Planner.
 *
 * The tab is always built; this switch only decides whether the user sees it.
 * The value lives in `meta`, so it is per device: a synced profile column would
 * need a change in `server/`, and the P4 planner no longer needs one.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { getCoachEnabled, setCoachEnabled } from "@/lib/meta";

export { setCoachEnabled };

/**
 * `true` unless the user turned it off.
 *
 * The answer is `undefined` for the first frame and on a fresh install. Both
 * count as on, so the common case never flashes the tab in and out.
 */
export function useCoachEnabled(): boolean {
  const enabled = useLiveQuery(() => getCoachEnabled(), []);
  return enabled !== false;
}

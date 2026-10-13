"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { Workout } from "@/lib/db-types";
import { getActiveWorkout } from "./repo";

/** The workout that is currently `active` or `paused`, if any (§8.3). */
export function useActiveWorkout(): Workout | undefined {
  return useLiveQuery(() => getActiveWorkout(), []);
}

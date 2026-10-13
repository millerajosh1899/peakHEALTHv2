"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { PrRecord } from "@/lib/db-types";
import { listRecordsBySetId } from "./repo";

/**
 * PR records keyed by the set that created them (PR-12, PR-14).
 *
 * Labels are never stored on the set, so every screen reads them from here and
 * they update automatically after a rebuild.
 */
export function usePrRecordsBySetId(): Map<string, PrRecord[]> | undefined {
  return useLiveQuery(() => listRecordsBySetId(), []);
}

/** Active records for one exercise, for the exercise header's PR summary. */
export function useActiveRecordsForExercise(
  exerciseId: string | undefined,
): PrRecord[] | undefined {
  return useLiveQuery(
    async () => {
      if (!exerciseId) return [];
      return import("./repo").then((module) => module.listActiveRecordsForExercise(exerciseId));
    },
    [exerciseId],
  );
}

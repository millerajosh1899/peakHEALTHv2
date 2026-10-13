"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { Profile } from "@/lib/db-types";
import { getProfile } from "./repo";

/**
 * Live profile row.
 *
 * `undefined` means "still loading". Callers must distinguish that from "no
 * profile yet" (which the bootstrap guards against) to avoid flashing defaults.
 */
export function useProfile(): Profile | undefined {
  return useLiveQuery(() => getProfile(), []);
}

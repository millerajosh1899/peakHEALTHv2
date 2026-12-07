"use client";

import { useEffect, type ReactNode } from "react";
import { ensureSeeded } from "@/lib/seed";
import { startSyncTriggers } from "@/lib/sync/runtime";

/**
 * Starts the first-run seed at **module evaluation** — before React has even
 * hydrated — and never blocks rendering on it.
 *
 * Why this is safe without a gate:
 * - The seed writes in ONE transaction (see `lib/seed.ts`), so readers only
 *   ever observe the pre-seed (empty) or post-seed (complete) state — never a
 *   half-initialised database.
 * - Every screen reads through `useLiveQuery`, which re-fires when the seed
 *   commits, so any query that ran pre-seed self-corrects automatically.
 *
 * Gating the whole app on this promise used to serialise the cold-start
 * waterfall (download JS → evaluate → hydrate → open IndexedDB → seed check →
 * only then render), which delayed the largest contentful paint by seconds on
 * a throttled phone.
 */
const seedPromise = typeof window === "undefined" ? null : ensureSeeded();

export function AppBootstrap({ children }: { children: ReactNode }) {
  useEffect(() => {
    // Surface a failed seed; a failure must not take the app down with it.
    seedPromise?.catch((error: unknown) => {
      console.error("Failed to seed the local database", error);
    });

    // AD-2: startup, 2 s after a write, on reconnect, on focus, every 60 s.
    // A local-only device never opens a request — the engine gates on the mode.
    return startSyncTriggers();
  }, []);

  return <>{children}</>;
}

"use client";

/**
 * Planner P4.1: read `features.planner` from `GET /api/v1/me`.
 *
 * The brief hides the Planner sub-tab when the flag is `false`. A server that
 * does not return `features` at all predates the planner, so it is treated as
 * available — the sub-tab then has something to say instead of silently
 * disappearing, and the request fails with the server's own error.
 *
 * `false` is also the state while the answer is unknown and whenever the server
 * cannot be reached: a gate fails closed, and the Coach tab is unaffected.
 */
import { useEffect, useRef, useState } from "react";
import type { ServerClient } from "@/lib/sync/serverClient";

export type PlannerClientFactory = (baseUrl: string) => ServerClient;

export function usePlannerEnabled({
  connected,
  url,
  createClient,
}: {
  connected: boolean;
  url: string;
  createClient: PlannerClientFactory;
}): boolean {
  // Keyed by address: an answer for a server we already left must not count.
  const [answer, setAnswer] = useState<{ url: string; enabled: boolean } | null>(null);

  // The factory is a test seam, not state: a ref keeps an inline arrow from
  // refetching on every render (same pattern as CoachScreen).
  const factoryRef = useRef(createClient);
  useEffect(() => {
    factoryRef.current = createClient;
  }, [createClient]);

  useEffect(() => {
    if (!connected || !url) return;

    let cancelled = false;
    // The answer lands after the await, never during the effect body itself.
    void (async () => {
      try {
        const user = await factoryRef.current(url).me();
        if (!cancelled) setAnswer({ url, enabled: user?.features?.planner !== false });
      } catch {
        // No answer: keep the gate closed rather than offering a tab that cannot work.
        if (!cancelled) setAnswer({ url, enabled: false });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [connected, url]);

  // No connection, no known address, or an answer for another server: hidden.
  return connected && answer !== null && answer.url === url && answer.enabled;
}

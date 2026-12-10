/**
 * Planner P5.1: tell the server that a plan's workout was finished.
 *
 * Fire-and-forget. The workout is already saved on this device and will sync, so
 * a failed status call must never hold the athlete on the summary screen. One
 * retry covers a lost moment of connection; anything else is bookkeeping lost,
 * and the server can still see the workout by its `plan_id`.
 *
 * A local-only device has no plan row on a server, so it does nothing.
 */
import { getAuthToken, getServerUrl } from "@/lib/meta";
import { createServerClient, type ServerClient } from "@/lib/sync/serverClient";

export type PlanClientFactory = (baseUrl: string) => ServerClient;

/** Tests pass a fake; the app builds the real client from `meta`. */
const defaultFactory: PlanClientFactory = (baseUrl) =>
  createServerClient({ baseUrl, getToken: getAuthToken });

/** True when the server accepted the change. */
export async function markPlanCompleted(
  planId: string,
  createClient: PlanClientFactory = defaultFactory,
): Promise<boolean> {
  const [url, token] = await Promise.all([getServerUrl(), getAuthToken()]);
  if (!url || !token) return false;

  const client = createClient(url);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await client.setPlanStatus(planId, { status: "completed" });
      return true;
    } catch {
      // Try once more, then stop quietly.
    }
  }
  return false;
}

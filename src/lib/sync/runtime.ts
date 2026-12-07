/**
 * The app-wide sync engine and its triggers (v3 Phase 3).
 *
 * One engine instance means one single-flight guard for the whole app: a
 * debounced write, a focus event and the 60 s tick can all land together and
 * still share a single pass.
 *
 * The client is built per run from `meta.serverUrl`, so changing servers in
 * Settings needs no re-wiring and no address is ever hard-coded.
 */
import { getAuthToken, getServerUrl } from "../meta";
import { createSyncEngine } from "./engine";
import { createServerClient } from "./serverClient";
import { onLocalWrite } from "./syncBus";

/** A burst of writes (typing weights, tapping through sets) coalesces into one push. */
const WRITE_DEBOUNCE_MS = 2_000;

/** Periodic pass while the app is open, so another device's changes arrive. */
const POLL_INTERVAL_MS = 60_000;

export const syncEngine = createSyncEngine({
  getClient: async () => {
    const baseUrl = await getServerUrl();
    if (!baseUrl) return null;
    return createServerClient({ baseUrl, getToken: getAuthToken });
  },
});

/** What the Settings "Sync now" button calls. */
export function syncNow(): Promise<void> {
  return syncEngine.sync();
}

/**
 * Install every trigger: startup, 2 s after a write, on reconnect, on focus, and
 * every 60 s. Returns a cleanup function.
 *
 * Safe to call in local mode — the engine's gate returns before any request, so
 * a local-only device never opens a socket.
 */
export function startSyncTriggers(): () => void {
  if (typeof window === "undefined") return () => {};

  let writeTimer: ReturnType<typeof setTimeout> | null = null;

  const afterWrite = () => {
    if (writeTimer) clearTimeout(writeTimer);
    writeTimer = setTimeout(() => {
      writeTimer = null;
      void syncEngine.sync();
    }, WRITE_DEBOUNCE_MS);
  };

  const runNow = () => {
    void syncEngine.sync();
  };

  const stopWatchingWrites = onLocalWrite(afterWrite);
  window.addEventListener("online", runNow);
  window.addEventListener("focus", runNow);
  const interval = window.setInterval(runNow, POLL_INTERVAL_MS);

  // Startup.
  void syncEngine.sync();

  return () => {
    stopWatchingWrites();
    window.removeEventListener("online", runNow);
    window.removeEventListener("focus", runNow);
    window.clearInterval(interval);
    if (writeTimer) clearTimeout(writeTimer);
  };
}

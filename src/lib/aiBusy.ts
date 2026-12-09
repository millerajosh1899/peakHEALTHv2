"use client";

/**
 * P4.0: the one AI-busy state both Coach and Planner share.
 *
 * The server runs one AI request per athlete at a time, so the app must know
 * which tab holds it. The state lives here (not in a screen) because the Coach
 * tab and the Planner sub-tab are two views of the same lock.
 *
 * It is mirrored to `sessionStorage` so a reload mid-request still shows busy,
 * and an entry older than {@link AI_BUSY_STALE_MS} is treated as dead: a request
 * that never settled must not lock the app forever.
 */
import { useSyncExternalStore } from "react";

export type AiKind = "coach" | "planner";

export interface AiActivity {
  kind: AiKind;
  /** `Date.now()` when the request started. */
  startedAt: number;
  /** Identifies the request, so only its own settle can clear the state. */
  requestKey: string;
}

/** A request older than this is treated as stale and cleared (brief: 120 s). */
export const AI_BUSY_STALE_MS = 120_000;

/** How often a `409 ai_busy` polls `GET /api/v1/coach/ai-status`. */
export const AI_STATUS_POLL_MS = 5_000;

/** How long that polling runs before it gives up (brief: 2 min). */
export const AI_STATUS_POLL_MAX_MS = 120_000;

/** The `sessionStorage` key. Also read by tests. */
export const AI_ACTIVITY_STORAGE_KEY = "peakhealth.aiActivity";

/** What `GET /api/v1/coach/ai-status` returns, as this module needs it. */
export interface AiStatusLike {
  busy: boolean;
  activeKind: AiKind | null;
}

let activity: AiActivity | null = null;
let loaded = false;
let sequence = 0;
const listeners = new Set<() => void>();

function isKind(value: unknown): value is AiKind {
  return value === "coach" || value === "planner";
}

/** Read the stored activity, ignoring anything malformed. */
function readStored(): AiActivity | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(AI_ACTIVITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const candidate = parsed as Partial<AiActivity>;
    if (!isKind(candidate.kind)) return null;
    if (typeof candidate.startedAt !== "number") return null;
    if (typeof candidate.requestKey !== "string") return null;
    return {
      kind: candidate.kind,
      startedAt: candidate.startedAt,
      requestKey: candidate.requestKey,
    };
  } catch {
    return null;
  }
}

function persist(next: AiActivity | null): void {
  if (typeof window === "undefined") return;
  try {
    if (next === null) {
      window.sessionStorage.removeItem(AI_ACTIVITY_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(AI_ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // A blocked storage (private mode, quota) loses the reload guard, not the state.
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

function store(next: AiActivity | null): void {
  activity = next;
  persist(next);
  notify();
}

/** True when `activity` is older than the stale limit. */
export function isActivityStale(
  candidate: AiActivity,
  now: number = Date.now(),
): boolean {
  return now - candidate.startedAt > AI_BUSY_STALE_MS;
}

/**
 * The current activity, or null. A stale entry is cleared on read, so a request
 * that died with the tab cannot block the next one.
 */
export function getAiActivity(): AiActivity | null {
  if (!loaded) {
    loaded = true;
    activity = readStored();
  }
  if (activity && isActivityStale(activity)) {
    store(null);
  }
  return activity;
}

/** Mark the start of a request. Returns the entry, whose key must be passed back. */
export function beginAiActivity(kind: AiKind): AiActivity {
  sequence += 1;
  const next: AiActivity = {
    kind,
    startedAt: Date.now(),
    requestKey: `${kind}-${Date.now()}-${sequence}`,
  };
  store(next);
  return next;
}

/** Clear only if the settled request is the one that holds the state. */
export function endAiActivity(requestKey: string): void {
  const current = getAiActivity();
  if (!current || current.requestKey !== requestKey) return;
  store(null);
}

/**
 * Adopt a busy state the server reported (`409 ai_busy`) or `ai-status` returned.
 *
 * The entry keeps the original start time when one is known, so the stale limit
 * still measures one request rather than restarting on every poll.
 */
export function adoptAiActivity(
  kind: AiKind,
  startedAt: number = Date.now(),
): AiActivity {
  sequence += 1;
  const current = getAiActivity();
  const next: AiActivity = {
    kind,
    startedAt: current ? current.startedAt : startedAt,
    requestKey: `adopted-${Date.now()}-${sequence}`,
  };
  store(next);
  return next;
}

/** Clear the state (sign-out, or the server says nothing is running). */
export function clearAiActivity(): void {
  if (getAiActivity() === null) return;
  store(null);
}

/** Subscribe for `useSyncExternalStore`. */
export function subscribeAiActivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The React view of the shared state. */
export function useAiActivity(): AiActivity | null {
  return useSyncExternalStore(
    subscribeAiActivity,
    getAiActivity,
    () => null,
  );
}

/**
 * Ask the server once whether it is busy, and reconcile the local state:
 * clear it when the server says free, adopt the kind when it names one.
 *
 * Called on app start and on returning to the foreground, per the brief.
 */
export async function reconcileAiActivity(
  probe: () => Promise<AiStatusLike>,
): Promise<void> {
  if (getAiActivity() === null) return;
  try {
    const status = await probe();
    if (!status.busy) {
      clearAiActivity();
      return;
    }
    if (status.activeKind && status.activeKind !== activity?.kind) {
      adoptAiActivity(status.activeKind);
    }
  } catch {
    // An unreachable server cannot free the lock, so the state stays until stale.
  }
}

/**
 * Poll `ai-status` until it reports free, for up to
 * {@link AI_STATUS_POLL_MAX_MS}. Returns a stop function.
 *
 * This is the `409` path: the app must not guess when the other tab finished.
 */
export function startAiStatusPolling(
  probe: () => Promise<AiStatusLike>,
  options: { intervalMs?: number; maxMs?: number } = {},
): () => void {
  const interval = options.intervalMs ?? AI_STATUS_POLL_MS;
  const max = options.maxMs ?? AI_STATUS_POLL_MAX_MS;
  const startedAt = Date.now();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const tick = async () => {
    if (stopped) return;
    try {
      const status = await probe();
      if (stopped) return;
      if (!status.busy) {
        clearAiActivity();
        stop();
        return;
      }
    } catch {
      // Keep polling: a single failed status call is not a free lock.
    }
    if (Date.now() - startedAt >= max) {
      stop();
      return;
    }
    timer = setTimeout(() => void tick(), interval);
  };

  const stop = () => {
    stopped = true;
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  void tick();
  return stop;
}

/** Test seam: forget the in-memory copy so the next read reloads storage. */
export function resetAiActivityForTests(): void {
  activity = null;
  loaded = false;
  sequence = 0;
  listeners.clear();
  persist(null);
}

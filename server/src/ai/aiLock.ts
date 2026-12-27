import { randomUUID } from "node:crypto";

/**
 * One AI request per user at a time (Coach chat or Planner).
 *
 * The API runs as one container, so an in-memory Map is correct: every request
 * reaches the same process. The lock is shared by `routes/coach.ts` and
 * `routes/planner.ts`.
 */

/** The app waits 95 s for the coach; the webhook budget is 90 s. */
export const COACH_TIMEOUT_MS = 90_000;

/** Entries older than the longest run plus this grace are treated as free. */
export const AI_LOCK_GRACE_MS = 15_000;

export type AiKind = "coach" | "planner";

export interface ActiveLock {
  readonly kind: AiKind;
  readonly startedAt: number;
  readonly requestId: string;
}

export interface AiLockStatus {
  readonly busy: boolean;
  readonly activeKind: AiKind | null;
  readonly startedAt: number | null;
}

export class AiLock {
  private readonly entries = new Map<string, ActiveLock>();
  private staleAfterMs: number;
  private readonly now: () => number;

  constructor(options: { staleAfterMs?: number; now?: () => number } = {}) {
    this.staleAfterMs =
      options.staleAfterMs ?? Math.max(COACH_TIMEOUT_MS, 45_000) + AI_LOCK_GRACE_MS;
    this.now = options.now ?? Date.now;
  }

  configureStaleAfter(staleAfterMs: number): void {
    this.staleAfterMs = staleAfterMs;
  }

  private prune(userId: string): void {
    const entry = this.entries.get(userId);
    if (entry && this.now() - entry.startedAt >= this.staleAfterMs) {
      this.entries.delete(userId);
    }
  }

  tryAcquire(
    userId: string,
    kind: AiKind,
  ): { ok: true; requestId: string } | { ok: false; active: ActiveLock } {
    this.prune(userId);
    const existing = this.entries.get(userId);
    if (existing) return { ok: false, active: existing };
    const entry: ActiveLock = { kind, startedAt: this.now(), requestId: randomUUID() };
    this.entries.set(userId, entry);
    return { ok: true, requestId: entry.requestId };
  }

  release(userId: string, requestId: string): void {
    const entry = this.entries.get(userId);
    if (entry && entry.requestId === requestId) {
      this.entries.delete(userId);
    }
  }

  status(userId: string): AiLockStatus {
    this.prune(userId);
    const entry = this.entries.get(userId);
    if (!entry) return { busy: false, activeKind: null, startedAt: null };
    return { busy: true, activeKind: entry.kind, startedAt: entry.startedAt };
  }

  clear(): void {
    this.entries.clear();
  }
}

let shared = new AiLock();

/** The lock used by every route. `server.ts` sets the stale age at boot. */
export function getAiLock(): AiLock {
  return shared;
}

export function configureAiLock(staleAfterMs: number): void {
  shared.configureStaleAfter(staleAfterMs);
}

/** Test helper: start each test with a fresh empty lock. */
export function resetAiLock(): void {
  shared = new AiLock();
}

/** The JSON fields of a `409 ai_busy` body. */
export function aiBusyExtra(
  active: { kind: AiKind; startedAt: number },
  plannerAiTimeoutMs: number,
  now: number = Date.now(),
): { activeKind: AiKind; retryAfterSeconds: number } {
  const budget = active.kind === "coach" ? COACH_TIMEOUT_MS : plannerAiTimeoutMs;
  const remainingMs = budget - (now - active.startedAt);
  const retryAfterSeconds = Math.max(3, Math.ceil(remainingMs / 1000));
  return { activeKind: active.kind, retryAfterSeconds };
}

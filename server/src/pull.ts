import type { SyncTable } from "./schema.ts";

/** Contract §2.3 pull paging. */
export const PULL_DEFAULT_LIMIT = 500;
export const PULL_MAX_LIMIT = 1000;

export interface SeqEntry {
  readonly seq: number;
  readonly table: SyncTable;
  readonly row: Record<string, unknown>;
}

export interface PullChange {
  readonly table: SyncTable;
  readonly row: Record<string, unknown>;
}

export interface PullPage {
  readonly changes: PullChange[];
  readonly nextCursor: number;
  readonly hasMore: boolean;
}

/** `cursor` is an opaque non-negative integer; anything else is 0. */
export function parseCursor(value: string | null): number {
  if (!value) return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function parseLimit(value: string | null): number {
  if (!value) return PULL_DEFAULT_LIMIT;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return PULL_DEFAULT_LIMIT;
  return Math.min(Math.max(1, parsed), PULL_MAX_LIMIT);
}

/**
 * Merge the per-table results into one page ordered by `sync_seq`.
 *
 * Callers ask every table for `limit + 1` rows, so `hasMore` is exact: more
 * entries than fit in the page means another page exists.
 */
export function buildPullPage(
  entries: readonly SeqEntry[],
  cursor: number,
  limit: number,
): PullPage {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  const page = ordered.slice(0, limit);
  const last = page.at(-1);

  return {
    changes: page.map((entry) => ({ table: entry.table, row: entry.row })),
    nextCursor: last ? last.seq : cursor,
    hasMore: ordered.length > limit,
  };
}

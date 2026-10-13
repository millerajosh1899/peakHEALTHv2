"use client";

import { Trophy } from "lucide-react";
import type { PrRecord } from "@/lib/db-types";
import { OVERALL_SCOPE } from "../logic/buildBoard";
import { activeRecords, prLabels } from "../logic/boards";

/**
 * §7.3: the exercise header shows "the current PR summary for **this gym**: best
 * weight × reps and the top 3 records on the board".
 *
 * Falls back to the Overall board when the workout has no gym (or an "Other"
 * gym), because those workouts only count toward Overall (AD-11).
 */
export function PrSummary({
  records,
  scope,
  scopeLabel,
}: {
  records: PrRecord[];
  /** The workout's gym id, or `null` for Overall. */
  scope: string | null;
  scopeLabel: string;
}) {
  const resolvedScope = scope ?? OVERALL_SCOPE;
  const board = activeRecords(records.filter((record) => record.scope === resolvedScope));

  if (board.length === 0) {
    return (
      <p className="border-b border-hairline px-4 py-2 text-xs text-muted">
        No PRs yet for {scopeLabel}.
      </p>
    );
  }

  const best = board[0];
  const top = board.slice(0, 3);

  return (
    <div className="border-b border-hairline px-4 py-2">
      <p className="flex items-center gap-1 text-xs font-medium text-accent">
        <Trophy aria-hidden className="h-3 w-3" />
        Best at {scopeLabel}
        <span className="tnum font-mono">
          {best.weight} × {best.reps}
        </span>
      </p>
      <ul className="mt-1 flex flex-wrap gap-1">
        {top.map((record) => (
          <li
            key={record.id}
            className="tnum rounded-full border border-hairline px-2 py-0.5 font-mono text-[11px] text-muted"
          >
            {record.weight} × {record.reps}
            <span className="ml-1 opacity-70">{prLabels(record).join("/")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

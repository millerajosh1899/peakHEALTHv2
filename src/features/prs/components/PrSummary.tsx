"use client";

import { Trophy } from "lucide-react";
import type { PrRecord } from "@/lib/db-types";
import { OVERALL_SCOPE } from "../logic/buildBoard";
import { activeRecords, prLabels } from "../logic/boards";

/**
 * §7.3: the current PR summary for one board — best weight × reps and the top 3
 * records. Falls back to the Overall board when the workout has no gym (or an
 * "Other" gym), because those workouts only count toward Overall (AD-11).
 *
 * Layout-neutral on purpose: the caller supplies the frame, so this renders both
 * inside the exercise history sheet (where §7.3's summary now lives) and anywhere
 * else a board summary is wanted.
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
    return <p className="text-xs text-muted">No PRs yet for {scopeLabel}.</p>;
  }

  const best = board[0];
  const top = board.slice(0, 3);

  return (
    <div>
      <p className="flex items-center gap-1 text-xs font-medium text-accent-ink">
        <Trophy aria-hidden className="h-3 w-3" strokeWidth={1.5} />
        Best at {scopeLabel}
        <span className="tnum font-mono">
          {best.weight} × {best.reps}
        </span>
      </p>
      <ul className="mt-1 flex flex-wrap gap-1">
        {top.map((record) => (
          <li
            key={record.id}
            className="tnum rounded-tag border border-hairline px-2 py-0.5 font-mono text-[11px] text-muted"
          >
            {record.weight} × {record.reps}
            <span className="ml-1 opacity-70">{prLabels(record).join("/")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

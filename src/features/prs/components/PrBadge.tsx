"use client";

import { Trophy } from "lucide-react";
import { cn } from "@/lib/cn";
import type { PrRecord } from "@/lib/db-types";
import { prLabels } from "../logic/boards";

/**
 * PR-3 / PR-4 / PR-5: a trophy chip showing the label(s) and `weight × reps`,
 * qualified with the scope (Overall and/or the gym name).
 *
 * §11: trophy chips use the accent glow, and the confetti burst on the toast is
 * suppressed by the global `prefers-reduced-motion` rule.
 */
export function PrBadge({
  records,
  scopeLabels,
  className,
}: {
  records: PrRecord[];
  /** scope value -> display name, e.g. `{ overall: "Overall", "gym-1": "Home Gym" }`. */
  scopeLabels: Record<string, string>;
  className?: string;
}) {
  if (records.length === 0) return null;

  const labels = [...new Set(records.flatMap((record) => prLabels(record)))].join(" + ");
  const scopes = [
    ...new Set(
      records.map((record) => scopeLabels[record.scope] ?? record.scope),
    ),
  ].join(", ");
  const { weight, reps } = records[0];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-transparent bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent",
        "shadow-[0_0_12px_var(--accent-glow)]",
        className,
      )}
    >
      <Trophy aria-hidden className="h-3 w-3" />
      <span className="tnum font-mono">
        {labels} · {weight} × {reps}
      </span>
      <span className="opacity-80">({scopes})</span>
    </span>
  );
}

/**
 * The text used by the live alert toast (PR-14), e.g.
 * `Weight PR + Rep PR · 225 × 5`.
 */
export function prAlertText(
  records: PrRecord[],
  scopeLabels: Record<string, string>,
): string {
  if (records.length === 0) return "";
  const labels = [...new Set(records.flatMap((record) => prLabels(record)))].join(" + ");
  const scopes = [
    ...new Set(records.map((record) => scopeLabels[record.scope] ?? record.scope)),
  ].join(", ");
  const { weight, reps } = records[0];
  return `${labels} · ${weight} × ${reps} · ${scopes}`;
}

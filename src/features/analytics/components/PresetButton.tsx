"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A quiet preset button for a date range, a grain or a metric.
 *
 * v5: the chosen one is a surface step with a hairline, not an accent pill, so
 * the accent stays on the data. Row height stays 36px so a phone can still hit
 * it, and the row wraps instead of scrolling.
 */
export function PresetButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-9 whitespace-nowrap rounded-tag border px-2.5 text-xs font-medium transition-colors duration-[120ms] ease-out-soft",
        active
          ? "border-hairline bg-raised text-fg"
          : "border-transparent text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

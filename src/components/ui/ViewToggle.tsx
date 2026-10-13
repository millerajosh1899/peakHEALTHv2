"use client";

import { BarChart3, Table2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type AnalyticsView = "chart" | "table";

/**
 * §7.8: "Each section has a Chart/Table toggle."
 *
 * A two-button segmented control rather than a switch, because the two states are
 * peers and both need a visible label.
 */
export function ViewToggle({
  value,
  onChange,
  label,
}: {
  value: AnalyticsView;
  onChange: (next: AnalyticsView) => void;
  /** Describes the section, for the accessible group name. */
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={`${label} view`}
      className="inline-flex overflow-hidden rounded-card border border-hairline"
    >
      {(
        [
          { view: "chart" as const, Icon: BarChart3, text: "Chart" },
          { view: "table" as const, Icon: Table2, text: "Table" },
        ] satisfies Array<{ view: AnalyticsView; Icon: typeof BarChart3; text: string }>
      ).map(({ view, Icon, text }) => (
        <button
          key={view}
          type="button"
          aria-pressed={value === view}
          onClick={() => onChange(view)}
          className={cn(
            "flex min-h-9 items-center gap-1 px-2.5 text-xs font-medium",
            value === view ? "bg-accent-soft text-accent" : "text-muted hover:text-fg",
          )}
        >
          <Icon aria-hidden className="h-3.5 w-3.5" />
          {text}
        </button>
      ))}
    </div>
  );
}

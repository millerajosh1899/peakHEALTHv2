"use client";

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Radix Collapsible wrapped in our own component (§2, §4).
 *
 * Used for the workout exercise cards (§7.3), the Settings sections (§7.9) and
 * the analytics dashboards (§7.8), so the open/closed styling lives in one place.
 */
export const Collapsible = CollapsiblePrimitive.Root;
export const CollapsibleTrigger = CollapsiblePrimitive.Trigger;
export const CollapsibleContent = CollapsiblePrimitive.Content;

/**
 * A full-width card header that toggles the collapsible it lives inside.
 *
 * `trailing` sits **inside** the toggle (counters, badges). `action` sits beside it
 * as a separate control, for buttons that must stay reachable while the section is
 * collapsed — a button cannot be nested inside the trigger, which is itself one.
 */
export function CollapsibleHeader({
  children,
  className,
  trailing,
  action,
}: {
  children: ReactNode;
  className?: string;
  trailing?: ReactNode;
  action?: ReactNode;
}) {
  const trigger = (
    <CollapsibleTrigger
      className={cn(
        "group flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left",
        // Beside an action the trigger shares the row, so it has to be able to shrink.
        action && "min-w-0 flex-1 pr-1",
        className,
      )}
    >
      <span className="min-w-0 flex-1 text-sm font-medium">{children}</span>
      {trailing}
      <ChevronDown
        aria-hidden
        className="h-5 w-5 shrink-0 text-muted transition-transform duration-[160ms] ease-out-soft group-data-[state=open]:rotate-180"
      />
    </CollapsibleTrigger>
  );

  if (!action) return trigger;

  return (
    <div className="flex items-center">
      {trigger}
      <span className="shrink-0 pr-2">{action}</span>
    </div>
  );
}

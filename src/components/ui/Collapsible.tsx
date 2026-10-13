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

/** A full-width card header that toggles the collapsible it lives inside. */
export function CollapsibleHeader({
  children,
  className,
  trailing,
}: {
  children: ReactNode;
  className?: string;
  trailing?: ReactNode;
}) {
  return (
    <CollapsibleTrigger
      className={cn(
        "group flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left",
        className,
      )}
    >
      <span className="min-w-0 flex-1 text-sm font-semibold">{children}</span>
      {trailing}
      <ChevronDown
        aria-hidden
        className="h-5 w-5 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180"
      />
    </CollapsibleTrigger>
  );
}

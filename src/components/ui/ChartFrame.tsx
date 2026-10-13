"use client";

import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/cn";

/**
 * A fixed-height frame for a chart, with a built-in empty state.
 *
 * Charts need an explicit height or `recharts` collapses to zero; centralising
 * that here keeps every dashboard consistent (§11 layout).
 */
export function ChartFrame({
  children,
  isEmpty = false,
  emptyTitle = "No data in this range",
  emptyDescription = "Try widening the date range or clearing a filter.",
  height = 260,
  className,
}: {
  children: ReactNode;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  height?: number;
  className?: string;
}) {
  if (isEmpty) {
    return (
      <EmptyState title={emptyTitle} description={emptyDescription} className={className} />
    );
  }

  return (
    <div className={cn("w-full", className)} style={{ height }}>
      {children}
    </div>
  );
}

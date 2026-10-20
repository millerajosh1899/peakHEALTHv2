import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * §2 featured card: an accent border plus a soft glow. Used for the dashboard
 * hero, the active nav item and the selected settings row.
 */
export function FeaturedCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-card border border-accent/40 bg-card shadow-[0_0_24px_var(--accent-glow)]",
        className,
      )}
      {...props}
    />
  );
}

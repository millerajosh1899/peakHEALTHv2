import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A small tag used for muscle groups, set types and equipment (§7.3).
 *
 * v5: a 6px tag, not a pill. `tone="accent"` is the only coloured one, and it is
 * reserved for the PR and the set in front of you.
 */
export function Chip({
  className,
  tone = "neutral",
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "accent" | "success" | "danger";
  children: ReactNode;
}) {
  const tones: Record<string, string> = {
    neutral: "border-hairline bg-raised text-muted",
    accent: "border-transparent bg-accent-soft text-accent-ink",
    success: "border-hairline bg-raised text-success",
    danger: "border-hairline bg-raised text-danger",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-tag border px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

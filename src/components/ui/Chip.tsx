import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A small pill used for muscle groups, set types and equipment tags (§7.3).
 *
 * `tone="accent"` is used for PR badges and the completed-set rail (§11).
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
    accent: "border-transparent bg-accent-soft text-accent",
    success: "border-transparent bg-accent-soft text-success",
    danger: "border-transparent bg-raised text-danger",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

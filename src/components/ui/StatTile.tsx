import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

type StatTone = "accent" | "success" | "danger" | "warning" | "gold";

const TONES: Record<StatTone, string> = {
  accent: "text-accent",
  success: "text-success",
  danger: "text-danger",
  warning: "text-warning",
  gold: "text-pr-gold",
};

/**
 * §2 stat tile: a label, a big display-font metric, and an optional icon plus
 * footer (delta / sparkline). Used on the dashboard and the workout summary.
 */
export function StatTile({
  label,
  value,
  sub,
  icon: Icon,
  tone = "accent",
  footer,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card-edge rounded-card border border-hairline bg-card p-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted">{label}</span>
        {Icon && <Icon aria-hidden className={cn("h-4 w-4", TONES[tone])} />}
      </div>
      <p className="tnum mt-1 font-display text-metric font-bold leading-none">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
      {footer && <div className="mt-2">{footer}</div>}
    </div>
  );
}

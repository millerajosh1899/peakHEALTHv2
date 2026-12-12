import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * §2 stat tile: a label, one figure and an optional line under it.
 *
 * v5: no icon, no tone and no sparkline. A stat card is a number, and anything
 * added to fill it reads as decoration.
 */
export function StatTile({
  label,
  value,
  sub,
  footer,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card-edge rounded-card border border-hairline bg-card p-5", className)}>
      <p className="text-xs text-muted">{label}</p>
      <p className="tnum mt-2 text-metric font-medium leading-none">{value}</p>
      {sub && <p className="mt-1.5 text-xs text-muted">{sub}</p>}
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}

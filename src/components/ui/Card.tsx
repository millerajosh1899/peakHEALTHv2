import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * §11: a card is a hairline plus one line of light on its top edge. Depth on a
 * dark surface comes from the surface step, never a glow or a large shadow.
 */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "card-edge rounded-card border border-hairline bg-card text-fg",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-start justify-between gap-3 p-5", className)} {...props} />;
}

export function CardTitle({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn("text-sm font-medium", className)} {...props}>
      {children}
    </h3>
  );
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 pb-5", className)} {...props} />;
}

/** A big number with its label, used by the dashboard metric tiles (§7.1). */
export function MetricValue({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("tnum text-metric font-medium leading-none", className)}
      {...props}
    />
  );
}

export function MetricLabel({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-xs text-muted", className)}
      {...props}
    />
  );
}

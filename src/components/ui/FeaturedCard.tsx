import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * §2 featured card: one panel that leads a screen. Used for the dashboard's
 * start button.
 *
 * v5: it earns its place with a wider radius and a bigger figure, not with an
 * accent border and a glow.
 */
export function FeaturedCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "card-edge rounded-panel border border-hairline bg-card",
        className,
      )}
      {...props}
    />
  );
}

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * §2 icon tile: a 40px square on the raised surface, with the icon in the muted
 * text role.
 *
 * v5: no accent wash. An icon tile marks a row; it is not a place to spend the
 * accent.
 */
export function IconTile({
  icon: Icon,
  className,
}: {
  icon: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-raised text-muted",
        className,
      )}
    >
      <Icon aria-hidden className="h-5 w-5" />
    </span>
  );
}

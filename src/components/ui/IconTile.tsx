import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

type IconTileTone = "accent" | "success" | "danger" | "warning" | "gold";

const TONES: Record<IconTileTone, string> = {
  accent: "bg-accent-soft text-accent",
  success: "bg-accent-soft text-success",
  danger: "bg-accent-soft text-danger",
  warning: "bg-accent-soft text-warning",
  gold: "bg-accent-soft text-pr-gold",
};

/**
 * §2 icon tile: a 40px rounded square with an --accent-soft background and a
 * colored icon. Used by dashboards, settings rows and empty states.
 */
export function IconTile({
  icon: Icon,
  tone = "accent",
  className,
}: {
  icon: LucideIcon;
  tone?: IconTileTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
        TONES[tone],
        className,
      )}
    >
      <Icon aria-hidden className="h-5 w-5" />
    </span>
  );
}

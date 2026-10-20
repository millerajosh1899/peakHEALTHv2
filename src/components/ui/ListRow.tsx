import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconTile } from "./IconTile";

/**
 * §7.9 list row: icon tile, bold title, one-line description and a chevron.
 * Used by Settings and History.
 */
export function ListRow({
  icon,
  title,
  description,
  trailing,
  onClick,
  selected = false,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  trailing?: ReactNode;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
}) {
  const content = (
    <>
      <IconTile icon={icon} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        {description && (
          <span className="mt-0.5 block truncate text-xs text-muted">{description}</span>
        )}
      </span>
      {trailing ?? (
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted" />
      )}
    </>
  );

  const styles = cn(
    "flex w-full items-center gap-3 rounded-card border px-3 py-3 text-left",
    selected ? "border-accent/40 bg-accent-soft shadow-[0_0_16px_var(--accent-glow)]" : "border-transparent",
    className,
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={styles}>
        {content}
      </button>
    );
  }

  return <div className={styles}>{content}</div>;
}

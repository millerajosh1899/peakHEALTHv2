import { cn } from "@/lib/cn";

/**
 * §7.7 date block: an uppercase month over a large day number, used by history
 * and dashboard rows.
 */
export function DateBlock({ iso, className }: { iso: string; className?: string }) {
  const date = new Date(iso);
  const month = date.toLocaleDateString("en-US", { month: "short" });
  const day = date.toLocaleDateString("en-US", { day: "numeric" });

  return (
    <span
      className={cn(
        "flex w-11 shrink-0 flex-col items-center rounded-card border border-hairline bg-raised px-1 py-1.5",
        className,
      )}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
        {month}
      </span>
      <span className="tnum font-display text-lg font-bold leading-none">{day}</span>
    </span>
  );
}

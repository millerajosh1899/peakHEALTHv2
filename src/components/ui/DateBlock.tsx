import { cn } from "@/lib/cn";

/**
 * §7.7 date block: the month over the day number, used by history and dashboard
 * rows.
 *
 * v5: sentence case and a fixed width, so a column of dates lines up.
 */
export function DateBlock({ iso, className }: { iso: string; className?: string }) {
  const date = new Date(iso);
  const month = date.toLocaleDateString("en-US", { month: "short" });
  const day = date.toLocaleDateString("en-US", { day: "numeric" });

  return (
    <span
      className={cn(
        "flex w-11 shrink-0 flex-col items-center rounded-control border border-hairline bg-raised px-1 py-1.5",
        className,
      )}
    >
      <span className="text-[10px] text-muted">{month}</span>
      <span className="tnum text-lg font-medium leading-none">{day}</span>
    </span>
  );
}

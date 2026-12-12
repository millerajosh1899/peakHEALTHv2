"use client";

import { cn } from "@/lib/cn";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * §2 segmented control: a raised track whose selected segment lifts onto the
 * card surface with a hairline.
 *
 * v5: the selection is a surface step, not an accent fill, so the accent stays
 * free for the set in front of you.
 */
export function SegmentedControl<T extends string>({
  options,
  selected,
  onSelect,
  className,
}: {
  options: ReadonlyArray<SegmentOption<T>>;
  selected: T | undefined;
  onSelect: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      className={cn("flex flex-wrap gap-1 rounded-control bg-raised p-1", className)}
    >
      {options.map((option) => {
        const active = option.value === selected;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option.value)}
            className={cn(
              "min-h-11 flex-1 whitespace-nowrap rounded-tag px-3 text-sm font-medium transition-colors duration-[120ms] ease-out-soft",
              active
                ? "border border-hairline bg-card text-fg"
                : "border border-transparent text-muted hover:text-fg",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

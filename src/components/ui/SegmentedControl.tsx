"use client";

import { cn } from "@/lib/cn";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * §2 segmented control: a pill track whose selected segment is accent-filled
 * with --on-accent text. Used for theme/orientation/weight-unit and analytics
 * view switches.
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
      className={cn("flex flex-wrap gap-1 rounded-card bg-raised p-1", className)}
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
              "min-h-11 flex-1 rounded-card px-3 text-sm font-medium capitalize transition-colors",
              active ? "bg-accent text-on-accent" : "text-muted hover:text-fg",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

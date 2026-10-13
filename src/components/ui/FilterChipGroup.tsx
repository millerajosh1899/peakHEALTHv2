"use client";

import { compareAlphabetical } from "@/lib/sort";

/**
 * A wrap of toggleable chips used by the Exercise Picker's filter rows (§7.5)
 * and any other multi-select filter. Options are sorted alphabetically (AD-11).
 */
export function FilterChipGroup({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: Array<{ id: string; label: string }>;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const sorted = [...options].sort((a, b) => compareAlphabetical(a.label, b.label));

  return (
    <fieldset>
      <legend className="text-xs font-medium text-muted">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-1">
        {sorted.map((option) => {
          const isSelected = selected.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggle(option.id)}
              className={`min-h-9 rounded-full border px-3 text-xs font-medium ${
                isSelected
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-hairline text-muted hover:text-fg"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

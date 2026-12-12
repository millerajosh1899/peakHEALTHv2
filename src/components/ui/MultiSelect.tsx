"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { compareAlphabetical } from "@/lib/sort";

export interface MultiSelectOption {
  id: string;
  label: string;
}

/**
 * A multi-select built on Radix Popover (§2).
 *
 * AD-11: options are sorted alphabetically, case-insensitively. Used for
 * muscle groups, gym availability and the Exercise Picker's filters.
 */
export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder = "None",
  searchable = false,
  emptyLabel = "No options yet",
  baseline,
  id,
}: {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  searchable?: boolean;
  emptyLabel?: string;
  /**
   * The selection the caller pre-seeded. While `selected` still equals it, tapping
   * an option **replaces** the selection with just that option, so a pre-filtered
   * list narrows in one tap rather than one untap per option (§7.5).
   */
  baseline?: string[];
  id?: string;
}) {
  const [query, setQuery] = useState("");

  const sorted = [...options].sort((a, b) => compareAlphabetical(a.label, b.label));
  const visible = query.trim()
    ? sorted.filter((option) =>
        option.label.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : sorted;

  const selectedLabels = sorted
    .filter((option) => selected.includes(option.id))
    .map((option) => option.label);

  // Still sitting on the caller's baseline? Then this tap means "narrow to this one".
  const untouched =
    baseline !== undefined &&
    baseline.length === selected.length &&
    baseline.every((optionId) => selected.includes(optionId));

  const toggle = (optionId: string) => {
    if (untouched) {
      onChange([optionId]);
      return;
    }
    onChange(
      selected.includes(optionId)
        ? selected.filter((value) => value !== optionId)
        : [...selected, optionId],
    );
  };

  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        id={id}
        className={cn(
          "flex min-h-12 w-full items-center justify-between gap-2 rounded-control border border-hairline bg-card px-3 text-left text-sm",
          selectedLabels.length === 0 && "text-muted",
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          {selectedLabels.length === 0 ? placeholder : selectedLabels.join(", ")}
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          className="z-50 w-[var(--radix-popover-trigger-width)] rounded-control border border-hairline bg-card p-1 text-fg shadow-card"
        >
          {searchable && (
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search…"
              aria-label="Search options"
              // text-base: 16px prevents iOS Safari zooming when this search field is focused.
              className="mb-1 min-h-12 w-full rounded-tag border border-hairline bg-card px-3 text-base"
            />
          )}
          <div className="max-h-64 overflow-y-auto">
            {visible.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">{emptyLabel}</p>
            ) : (
              visible.map((option) => {
                const isSelected = selected.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => toggle(option.id)}
                    className="flex min-h-12 w-full items-center gap-2 rounded-tag px-3 text-left text-sm hover:bg-raised active:bg-raised"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                        isSelected ? "border-accent bg-accent" : "border-hairline",
                      )}
                    >
                      {isSelected && (
                        <Check className="h-3 w-3" style={{ color: "var(--accent-fg)" }} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

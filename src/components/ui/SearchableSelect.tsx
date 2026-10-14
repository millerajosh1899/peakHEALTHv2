"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { compareAlphabetical } from "@/lib/sort";

export interface SearchableSelectOption {
  id: string;
  label: string;
}

/**
 * A single-select, searchable dropdown built on Radix Popover (§2).
 *
 * AD-11: options are sorted alphabetically, case-insensitively. Used by the
 * Exercise Picker's type filter (§7.5); pick `MultiSelect` for a list where more
 * than one value may be active.
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyLabel = "No options yet",
  id,
}: {
  options: SearchableSelectOption[];
  value: string | null;
  onChange: (next: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const sorted = [...options].sort((a, b) => compareAlphabetical(a.label, b.label));
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? sorted.filter((option) => option.label.toLowerCase().includes(needle))
    : sorted;

  const selected = sorted.find((option) => option.id === value) ?? null;

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={close}>
      <PopoverPrimitive.Trigger
        id={id}
        className={cn(
          "flex min-h-12 w-full items-center justify-between gap-2 rounded-card border border-hairline bg-raised px-3 text-left text-sm",
          !selected && "text-muted",
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          className="z-50 w-[var(--radix-popover-trigger-width)] rounded-card border border-hairline bg-card p-1 text-fg shadow-lg"
        >
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Search options"
            // text-base: 16px prevents iOS Safari zooming when this search field is focused.
            className="mb-1 min-h-12 w-full rounded-lg border border-hairline bg-raised px-3 text-base"
          />
          <div className="max-h-64 overflow-y-auto">
            {visible.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">{emptyLabel}</p>
            ) : (
              visible.map((option) => {
                const isSelected = option.id === value;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(option.id);
                      close(false);
                    }}
                    className="flex min-h-12 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-raised active:bg-raised"
                  >
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {isSelected && <Check aria-hidden className="h-4 w-4 text-accent" />}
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

"use client";

import { X } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import type { HistoryFilters } from "../logic/filters";

export interface ActiveFilterChip {
  key: keyof HistoryFilters;
  label: string;
}

/**
 * §7.7: "a sheet with active-filter chips".
 *
 * Each chip is removable, so a single filter can be dropped without reopening
 * the sheet.
 */
export function ActiveFilterChips({
  chips,
  onClear,
}: {
  chips: ActiveFilterChip[];
  onClear: (key: keyof HistoryFilters) => void;
}) {
  if (chips.length === 0) return null;

  return (
    <ul className="mt-3 flex flex-wrap gap-1">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Chip>
            {chip.label}
            <button
              type="button"
              aria-label={`Clear ${chip.label} filter`}
              onClick={() => onClear(chip.key)}
              className="-mr-0.5 ml-0.5"
            >
              <X aria-hidden className="h-3 w-3" />
            </button>
          </Chip>
        </li>
      ))}
    </ul>
  );
}

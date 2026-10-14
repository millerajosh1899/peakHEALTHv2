"use client";

import { Field } from "@/components/ui/Input";
import { compareAlphabetical } from "@/lib/sort";

export interface FilterOption {
  id: string;
  label: string;
}

/**
 * A labelled `<select>` used by the history and analytics filter bars.
 *
 * Options are sorted alphabetically (AD-11), and an empty value clears the
 * filter rather than selecting a sentinel row.
 */
export function FilterSelect({
  id,
  label,
  anyLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  anyLabel: string;
  value: string | null;
  options: FilterOption[];
  onChange: (next: string | null) => void;
}) {
  const sorted = [...options].sort((a, b) => compareAlphabetical(a.label, b.label));

  return (
    <Field label={label} htmlFor={id}>
      <select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
        className="min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-sm text-fg"
      >
        <option value="">{anyLabel}</option>
        {sorted.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

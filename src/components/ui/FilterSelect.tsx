"use client";

import { Field } from "@/components/ui/Input";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { compareAlphabetical } from "@/lib/sort";

export interface FilterOption {
  id: string;
  label: string;
}

/**
 * A labelled, searchable single-select used by the history and analytics filter
 * bars. Options are sorted alphabetically (AD-11); the leading "any" option
 * (empty id) clears the filter.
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
  const withAny: FilterOption[] = [{ id: "", label: anyLabel }, ...sorted];

  return (
    <Field label={label} htmlFor={id}>
      <SearchableSelect
        id={id}
        options={withAny}
        value={value ?? ""}
        onChange={(next) => onChange(next || null)}
        placeholder={anyLabel}
      />
    </Field>
  );
}

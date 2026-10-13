/**
 * §8.1 Workout title: `"{focus_label} - {M/D}"` — it matches the legacy format,
 * and it can be edited afterwards. Pure.
 */
import { formatMonthDay } from "@/lib/dates";

export function buildWorkoutTitle(focusLabel: string, startedAt: Date | string): string {
  const focus = focusLabel.trim() || "Custom";
  return `${focus} - ${formatMonthDay(startedAt)}`;
}

/**
 * Strip a trailing ` - M/D` from a title, returning the focus label.
 *
 * Used by the CSV importer, where the focus must be recovered from the title
 * (the brief's regex is `/\s*-\s*\d{1,2}\/\d{1,2}\s*$/`).
 */
export function focusLabelFromTitle(title: string): string {
  const stripped = title.replace(/\s*-\s*\d{1,2}\/\d{1,2}\s*$/, "").trim();
  return stripped || "Custom";
}

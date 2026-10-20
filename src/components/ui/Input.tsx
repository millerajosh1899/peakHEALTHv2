import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * §11: labels on every input. Callers must pass an `id` plus a `<label htmlFor>`,
 * or an `aria-label`.
 *
 * `selectOnFocus` makes a field whose value is meant to be **replaced** editable in
 * one go: focusing selects the text, so the next keystroke overwrites it instead of
 * appending. Used by the numeric fields (D-26).
 */
export function Input({
  className,
  selectOnFocus = false,
  onFocus,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { selectOnFocus?: boolean }) {
  return (
    <input
      className={cn(
        // 48px target; text-base (16px) so iOS Safari does not zoom on focus.
        "min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-base text-fg",
        "placeholder:text-muted disabled:opacity-50",
        className,
      )}
      onFocus={(event) => {
        if (selectOnFocus) event.currentTarget.select();
        onFocus?.(event);
      }}
      {...props}
    />
  );
}

/** A textarea for notes, which render as plain text with whitespace preserved. */
export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-24 w-full rounded-card border border-hairline bg-raised p-3 text-base text-fg",
        "placeholder:text-muted disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/** A labelled field wrapper so every input gets a visible label (§11). */
export function Field({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <label htmlFor={htmlFor} className="block text-xs font-medium text-muted">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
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
        "min-h-12 w-full rounded-control border border-hairline bg-card px-3 text-base text-fg",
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
  ref,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** React 19 passes `ref` as a prop; the composer needs it to auto-expand. */
  ref?: React.Ref<HTMLTextAreaElement>;
}) {
  return (
    <textarea
      ref={ref}
      className={cn(
        "min-h-24 w-full rounded-control border border-hairline bg-card p-3 text-base text-fg",
        "placeholder:text-muted disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/**
 * A debounced notes textarea. Writes are committed after a short pause in typing
 * or on blur, so a long note does not hit IndexedDB on every keystroke.
 */
export function NotesInput({
  value,
  onSave,
  placeholder,
  className,
  ariaLabel,
}: {
  value: string;
  onSave: (value: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState(value);
  const timerRef = useRef<number | null>(null);
  const lastSavedRef = useRef(value);

  // Adopt external changes (e.g. a live-query refresh after the save lands).
  useEffect(() => {
    if (value !== lastSavedRef.current) {
      setDraft(value);
      lastSavedRef.current = value;
    }
  }, [value]);

  const commit = (next: string) => {
    if (next === lastSavedRef.current) return;
    lastSavedRef.current = next;
    onSave(next);
  };

  const schedule = (next: string) => {
    setDraft(next);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => commit(next), 500);
  };

  return (
    <Textarea
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={className}
      onChange={(event) => schedule(event.target.value)}
      onBlur={() => {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        commit(draft);
      }}
    />
  );
}

/**
 * A numeric input that keeps its own draft string, so a user can type a decimal
 * point (e.g. "45.") without the controlled value snapping it back to "45".
 * Commits the parsed number on each keystroke and 0 when emptied on blur.
 */
export function NumberDraftInput({
  value,
  onCommit,
  selectOnFocus = false,
  ...props
}: {
  value: number;
  onCommit: (value: number) => void;
  selectOnFocus?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur">) {
  const [draft, setDraft] = useState(() => String(value));
  const lastCommittedRef = useRef(value);

  // Adopt external changes (prefill, plate calculator) that differ from our last commit.
  useEffect(() => {
    if (value !== lastCommittedRef.current) {
      lastCommittedRef.current = value;
      setDraft(String(value));
    }
  }, [value]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") return;
    const parsed = Number.parseFloat(trimmed);
    if (!Number.isFinite(parsed)) return;
    lastCommittedRef.current = parsed;
    onCommit(parsed);
  };

  return (
    <Input
      {...props}
      selectOnFocus={selectOnFocus}
      value={draft}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        commit(raw);
      }}
      onBlur={() => {
        if (draft.trim() === "") {
          lastCommittedRef.current = 0;
          setDraft(String(0));
          onCommit(0);
        }
      }}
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

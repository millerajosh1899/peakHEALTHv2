"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * A numeric input with ± buttons.
 *
 * §6 requires >=44px tap targets, and §7.3 uses this for weight and reps where
 * a lifter is tapping mid-set with sweaty hands.
 */
export function NumberStepper({
  id,
  value,
  onChange,
  step = 1,
  min = 0,
  max,
  inputMode = "decimal",
  ariaLabel,
  className,
  disabled = false,
  placeholder,
}: {
  id?: string;
  value: number | "";
  onChange: (next: number | "") => void;
  step?: number;
  min?: number;
  max?: number;
  inputMode?: "decimal" | "numeric";
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  const current = typeof value === "number" ? value : 0;

  const clamp = (next: number) => {
    let result = next;
    if (min !== undefined) result = Math.max(min, result);
    if (max !== undefined) result = Math.min(max, result);
    // Avoid floating-point noise from repeated additions (0.1 + 0.2).
    return Math.round(result * 1000) / 1000;
  };

  const nudge = (direction: 1 | -1) => {
    if (value === "") {
      onChange(clamp(direction === 1 ? step : min ?? 0));
      return;
    }
    onChange(clamp(current + step * direction));
  };

  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-card border border-hairline bg-raised",
        disabled && "opacity-50",
        className,
      )}
    >
      <button
        type="button"
        aria-label={`Decrease ${ariaLabel}`}
        disabled={disabled}
        onClick={() => nudge(-1)}
        className="flex w-11 shrink-0 items-center justify-center text-muted hover:bg-hairline hover:text-fg disabled:opacity-50"
      >
        <Minus aria-hidden className="h-4 w-4" />
      </button>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        value={value === "" ? "" : String(value)}
        onChange={(event) => {
          const raw = event.target.value.trim();
          if (raw === "") {
            onChange("");
            return;
          }
          const parsed = Number.parseFloat(raw);
          // Ignore transient non-numeric input rather than fighting the user.
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        className="tnum min-w-0 flex-1 border-x border-hairline bg-transparent px-2 text-center font-mono text-sm outline-none"
      />
      <button
        type="button"
        aria-label={`Increase ${ariaLabel}`}
        disabled={disabled}
        onClick={() => nudge(1)}
        className="flex w-11 shrink-0 items-center justify-center text-muted hover:bg-hairline hover:text-fg disabled:opacity-50"
      >
        <Plus aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}

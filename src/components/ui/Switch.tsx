"use client";

import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/cn";

/** Radix Switch wrapped in our own component (§2). */
export function Switch({ className, ...props }: SwitchPrimitive.SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-hairline transition-colors duration-[160ms] ease-out-soft",
        "data-[state=checked]:border-transparent data-[state=checked]:bg-accent data-[state=unchecked]:bg-raised",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block h-4 w-4 rounded-full bg-fg shadow transition-transform",
          "translate-x-1 data-[state=checked]:translate-x-6",
          // The thumb sits on the accent fill when checked, so use the accent's
          // foreground for contrast instead of the body text color.
          "data-[state=checked]:bg-accent-fg",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

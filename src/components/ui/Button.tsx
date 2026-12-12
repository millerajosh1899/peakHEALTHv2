"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * §6: every tap target is at least 48px. All sizes below respect that, so a
 * `size="sm"` button is still thumb-friendly on a phone.
 *
 * v5: the primary action is chalk on dark and near-black on light, never an
 * accent fill and never a gradient. Hover is a surface step, the press is a one
 * percent scale down, and the only motion is colour and transform.
 */
const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 rounded-control font-medium transition-[background-color,border-color,color,transform] duration-[120ms] ease-out-soft active:scale-[0.99] disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary: "bg-action text-action-fg hover:bg-action-hover",
        secondary: "border border-hairline bg-card text-fg hover:bg-raised",
        outline: "border border-hairline bg-transparent text-fg hover:bg-raised",
        ghost: "bg-transparent text-muted hover:bg-raised hover:text-fg",
        danger: "bg-danger text-on-danger hover:opacity-90",
      },
      size: {
        sm: "h-11 px-3 text-sm",
        md: "h-12 px-4 text-sm",
        lg: "h-12 px-5 text-base",
        icon: "h-11 w-11 shrink-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render as the child element (e.g. a Next `<Link>`) instead of a button. */
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return (
    <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

export { buttonVariants };

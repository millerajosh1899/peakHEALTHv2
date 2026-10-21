"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/**
 * §6: every tap target is at least 48px. All sizes below respect that, so a
 * `size="sm"` button is still thumb-friendly on a phone.
 */
const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 rounded-card font-medium transition-[filter,background-color,color] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "text-accent-fg [background-image:var(--accent-gradient)] hover:brightness-110 active:brightness-95",
        secondary: "bg-raised text-fg hover:brightness-105 active:brightness-95",
        outline:
          "border border-hairline bg-transparent text-fg hover:bg-raised active:brightness-95",
        ghost: "bg-transparent text-fg hover:bg-raised active:brightness-95",
        danger: "bg-danger text-on-danger hover:brightness-110 active:brightness-95",
      },
      size: {
        sm: "h-12 px-3 text-sm",
        md: "h-12 px-4 text-sm",
        lg: "h-14 px-6 text-base",
        icon: "h-12 w-12 shrink-0",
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

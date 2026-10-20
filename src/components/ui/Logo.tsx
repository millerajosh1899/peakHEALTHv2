"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * §2 Branding: a mountain-peak logo mark + "peakHEALTH" wordmark. The mark is an
 * SVG that reads CSS variables (accent + accent-2), so it re-themes at runtime.
 */
export function Logo({
  className,
  showWordmark = true,
}: {
  className?: string;
  showWordmark?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className="h-7 w-7" />
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight">
          peak<span className="text-accent">HEALTH</span>
        </span>
      )}
    </span>
  );
}

/** The gradient mountain-peak mark, usable on its own (e.g. collapsed sidebar). */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <path d="M3 19 L10 5 L14 13 L16 9 L21 19 Z" fill={`url(#${id})`} />
      <path d="M10 5 L14 13 L12.2 13 L10 8 Z" fill="var(--on-accent)" opacity="0.9" />
    </svg>
  );
}

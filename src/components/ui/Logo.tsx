"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * §2 Branding: a simple mountain logo mark and "peakHEALTH" wordmark. The mark
 * is a vector SVG (crisp at any size) that reads CSS variables (accent +
 * accent-2), so it re-themes with the app's accent at runtime.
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
      <LogoMark className="h-10 w-10" />
      {showWordmark && (
        <span className="font-display text-xl font-bold tracking-tight">
          peak<span className="text-accent">HEALTH</span>
        </span>
      )}
    </span>
  );
}

/** The simple mountain mark, usable on its own (e.g. collapsed sidebar). */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={cn("h-10 w-10", className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}-m`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-2, var(--accent))" />
        </linearGradient>
      </defs>
      {/* Twin-peak mountain silhouette. */}
      <path d="M3 18.5 L10 5 L12 9.2 L14 5 L21 18.5 Z" fill={`url(#${id}-m)`} />
      {/* Snow cap on the left peak. */}
      <path d="M10 5 L11.7 9 L10 9 Z" fill="var(--on-accent)" opacity="0.92" />
    </svg>
  );
}

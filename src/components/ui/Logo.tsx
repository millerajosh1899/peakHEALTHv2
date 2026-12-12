"use client";

import { cn } from "@/lib/cn";

/**
 * §2 Branding: the mountain mark and the peakHEALTH wordmark.
 *
 * v5: one flat glyph in one solid colour. No gradient, no sparkle, no tile. The
 * mark stays a mountain because the product is called PeakHealth and the
 * mountain is what a lifter climbs.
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
      <LogoMark className="h-8 w-8" />
      {showWordmark && (
        <span className="text-[17px] font-medium leading-none tracking-tight">
          peak<span className="text-muted">HEALTH</span>
        </span>
      )}
    </span>
  );
}

/** The flat mountain mark, usable on its own (e.g. a collapsed sidebar). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("h-8 w-8", className)} aria-hidden>
      {/* Twin-peak silhouette, solid. */}
      <path d="M3 18.5 L10 5 L12 9.2 L14 5 L21 18.5 Z" fill="var(--accent)" />
      {/* Snow cap on the left peak, cut out of the fill. */}
      <path d="M10 5 L11.7 9 L10 9 Z" fill="var(--bg)" />
    </svg>
  );
}

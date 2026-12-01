"use client";

import { cn } from "@/lib/cn";
import { useServerAvatarSrc } from "@/lib/sync/useServerAvatar";

/**
 * §2 avatar: the user's image, or an initial in a circle when none is set.
 *
 * `src` is a local data URL, or `server:<version>` once the app is connected to
 * a home server (Phase 4); both become something the browser can display, and
 * a server avatar that cannot be fetched falls back to the initial.
 */
export function Avatar({
  src,
  name,
  className,
}: {
  src: string | null;
  name: string;
  className?: string;
}) {
  const resolved = useServerAvatarSrc(src);
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline bg-raised text-sm font-semibold text-fg",
        className,
      )}
    >
      {resolved ? (
        <img src={resolved} alt={`${name}'s avatar`} className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden>{initial}</span>
      )}
    </span>
  );
}

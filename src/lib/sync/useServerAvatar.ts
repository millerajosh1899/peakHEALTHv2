"use client";

/**
 * Phase 4: display a `server:` avatar.
 *
 * The profile stores `server:<version>`, so the image is fetched once per
 * version and shown through an object URL; local-mode data URLs pass through
 * untouched. A failed fetch falls back to the initials the avatar already shows.
 */
import { useEffect, useState } from "react";
import { getServerAvatarObjectUrl, isServerAvatar } from "./avatar";

interface Loaded {
  /** The `server:<version>` reference this URL was fetched for. */
  for: string;
  url: string;
}

export function useServerAvatarSrc(src: string | null): string | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (typeof src !== "string" || !isServerAvatar(src)) return;

    let cancelled = false;
    void getServerAvatarObjectUrl(src)
      .then((url) => {
        if (!cancelled && url) setLoaded({ for: src, url });
      })
      .catch(() => {
        // Another device deleted it, or the server is unreachable: the avatar
        // falls back to the initial rather than showing a broken image.
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  // A local data URL (or no avatar) needs no request at all.
  if (!isServerAvatar(src)) return src;

  // A URL fetched for an older version is never shown for this one.
  return loaded?.for === src ? loaded.url : null;
}

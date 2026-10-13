"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ensureSeeded } from "@/lib/seed";

/**
 * Runs the one-time seed before the app renders, so no screen ever has to
 * handle a half-initialised database (no set types, no gyms, no profile).
 */
export function AppBootstrap({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    ensureSeeded()
      .catch((error: unknown) => {
        // A failed seed must not leave the app stuck on a skeleton forever.
        console.error("Failed to seed the local database", error);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) return <>{fallback}</>;
  return <>{children}</>;
}

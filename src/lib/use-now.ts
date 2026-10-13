"use client";

import { useEffect, useState } from "react";

/**
 * A clock that re-renders on an interval so derived values (the workout timer,
 * "time ago" labels) stay current without storing tick state.
 */
export function useNow(intervalMs = 1000, enabled = true): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, enabled]);

  return now;
}

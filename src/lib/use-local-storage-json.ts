"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * A JSON value persisted in localStorage, readable without hydration mismatches.
 *
 * Two subtleties this solves:
 *
 * 1. `getSnapshot` must return a **stable reference** when nothing changed, or
 *    React re-renders forever. Values are cached against the raw string, so an
 *    unchanged entry returns the identical parsed object.
 * 2. It must return something on the server. `getServerSnapshot` returns the
 *    fallback, so the prerendered HTML matches the first client render and the
 *    stored value is applied immediately after hydration.
 */
const CHANGE_EVENT = "peakhealth:local-storage";
const cache = new Map<string, { raw: string; parsed: unknown }>();

function read<T>(key: string, fallback: T): T {
  const raw = window.localStorage.getItem(key) ?? "";
  const cached = cache.get(key);
  if (cached && cached.raw === raw) return cached.parsed as T;

  let parsed: T = fallback;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as T;
    } catch {
      // A corrupt entry must not break the page; fall back to defaults.
      parsed = fallback;
    }
  }

  cache.set(key, { raw, parsed });
  return parsed;
}

function subscribe(key: string, onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) onChange();
  };
  const onLocalChange = () => onChange();

  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onLocalChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onLocalChange);
  };
}

export function useLocalStorageJson<T>(
  key: string,
  fallback: T,
): [T, (next: T) => void] {
  const value = useSyncExternalStore(
    useCallback((onChange: () => void) => subscribe(key, onChange), [key]),
    useCallback(() => read(key, fallback), [key, fallback]),
    () => fallback,
  );

  const setValue = useCallback(
    (next: T) => {
      window.localStorage.setItem(key, JSON.stringify(next));
      // The `storage` event only fires in *other* tabs, so notify this one too.
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key],
  );

  return [value, setValue];
}

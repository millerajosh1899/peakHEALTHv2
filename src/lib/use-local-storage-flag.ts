"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Subscribe to a boolean flag kept in localStorage.
 *
 * §4 of the brief says ephemeral UI state (open panels, collapsed nav) must not
 * live in the database, and §5 says zustand is only for ephemeral UI state.
 * localStorage is the right home for a preference that should survive a reload
 * but is not user data — and `useSyncExternalStore` is how React reads an
 * external store without calling `setState` inside an effect.
 */
const CHANGE_EVENT = "peakhealth:local-storage";

function subscribe(key: string, onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    // `key === null` means the whole store was cleared.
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

export function useLocalStorageFlag(key: string): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(
    useCallback((onChange: () => void) => subscribe(key, onChange), [key]),
    useCallback(() => window.localStorage.getItem(key) === "1", [key]),
    // Server/prerender snapshot: the flag is always off until the client reads it.
    () => false,
  );

  const setValue = useCallback(
    (next: boolean) => {
      window.localStorage.setItem(key, next ? "1" : "0");
      // The `storage` event only fires in *other* tabs, so notify this one too.
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key],
  );

  return [value, setValue];
}

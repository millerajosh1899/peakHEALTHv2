"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useProfile } from "@/features/profile";
import { applyAccent } from "@/lib/theme";
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";

/**
 * Applies `theme_mode` and `accent` to `<html>` as `data-*` attributes, which
 * is what the CSS token layer keys off.
 *
 * D-7: this uses `useLayoutEffect` (which React runs before paint) rather than a
 * blocking inline `<script>`, because §12.6 forbids `dangerouslySetInnerHTML`
 * and §12.5 wants a strict `script-src 'self'` CSP.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const profile = useProfile();
  const mode = profile?.theme_mode ?? "system";
  const accent = profile?.accent ?? "indigo";

  const [systemPrefersDark, setSystemPrefersDark] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setSystemPrefersDark(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  const resolvedMode = mode === "system" ? (systemPrefersDark ? "dark" : "light") : mode;

  useIsomorphicLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.mode = resolvedMode;
    root.dataset.accent = accent;
    // Derive the full accent token set from the chosen accent (§2, Layer 2).
    applyAccent(accent);

    // §13: the PWA's theme color follows the accent and the mode. Read the
    // resolved token rather than duplicating the palette here.
    const background = getComputedStyle(root).getPropertyValue("--bg").trim();
    if (background) {
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      meta.content = background;
    }
  }, [resolvedMode, accent]);

  return <>{children}</>;
}

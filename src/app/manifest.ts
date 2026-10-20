import type { MetadataRoute } from "next";

/**
 * Required under `output: "export"`: metadata routes must be explicitly static.
 */
export const dynamic = "force-static";

/**
 * §13: installable PWA manifest.
 *
 * `theme_color`/`background_color` use the dark surface, which is the app's
 * prerendered default (D-7). The live `<meta name="theme-color">` is updated by
 * ThemeProvider whenever the accent or mode changes.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // Stable identity: keeps the installed app's identity intact even if
    // start_url ever changes.
    id: "/",
    name: "PeakHealth — Workout Ledger",
    short_name: "PeakHealth",
    description:
      "A local-first workout tracker for progressive overload: plan, log, review and analyze.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#070D1A",
    theme_color: "#070D1A",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

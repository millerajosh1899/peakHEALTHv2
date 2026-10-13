import { serwist } from "@serwist/next/config";

/**
 * Serwist configurator mode (D-11).
 *
 * `@serwist/next` >= 9.4 builds the service worker in an external step that
 * runs *after* Next.js has prerendered everything, which is what allows
 * `output: "export"` to be precached. The default glob patterns target
 * `.next/static` and `.next/server`, which do not hold the exported HTML, so
 * this config points Serwist at `out/` — the directory `next build` emits and
 * the directory Netlify publishes.
 */
export default await serwist.withNextConfig(() => ({
  swSrc: "src/app/sw.ts",
  // The SW must land inside `out/`, because `next build` has already copied
  // `public/` into `out/` by the time `serwist build` runs.
  swDest: "out/sw.js",
  globDirectory: "out",
  globPatterns: ["**/*.{html,js,css,json,webmanifest,png,svg,ico,woff,woff2}"],
  globIgnores: ["404.html", "_next/**/*.map"],
  // `out/**/*.html` is already covered above; the default additionally globs
  // `.next/server/{app,pages}/**/*.html`, which does not exist under a static
  // export.
  precachePrerendered: false,
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
}));

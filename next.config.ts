import type { NextConfig } from "next";

/**
 * AD-5: the shipped artifact is a static export (`out/`), which is what Netlify
 * publishes and what the service worker precaches.
 *
 * Freebuff Sites builds the same app for Workers through OpenNext, and that
 * needs the opposite: a server build. OpenNext sets `NEXT_PRIVATE_STANDALONE`
 * (its equivalent of `output: "standalone"`) before it runs `next build`, and a
 * static export leaves it with no `.next/standalone` to package. So the export
 * is the default and is switched off **only** inside that build — `npm run
 * build` on its own is unchanged.
 */
const forWorkers = process.env.NEXT_PRIVATE_STANDALONE === "true";

const nextConfig: NextConfig = {
  // Undefined means Next's normal (server) build; see the note above.
  output: forWorkers ? undefined : "export",
  // Emit `path/index.html` so a direct hit on `/history/view/` resolves on a
  // static host (Netlify) without server-side redirects, which static export
  // cannot provide.
  trailingSlash: true,
  images: {
    // The default image loader needs a server, which static export forbids.
    unoptimized: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

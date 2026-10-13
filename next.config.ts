import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // AD-5: no server runtime and no API routes. Everything ships as static files.
  output: "export",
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

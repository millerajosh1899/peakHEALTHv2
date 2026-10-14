/**
 * Serves the static export in `out/` for the Playwright suite.
 *
 * The app ships as a static export with `trailingSlash: true`, so a route is a
 * directory containing `index.html` (`/history/` → `out/history/index.html`). This
 * mirrors what a static host does — including the `404.html` fallback — so the
 * end-to-end tests exercise the real artifact rather than the dev server, which
 * has no service worker and compiles routes on demand.
 *
 * Deliberately dependency-free: ~50 lines of `node:http` beats adding a static
 * server package for one job.
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../out/", import.meta.url));
const PORT = Number(process.env.PORT ?? 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** Resolve a URL path to a file, trying the directory index for extension-less paths. */
async function resolveFile(pathname) {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const base = join(ROOT, relative);

  const candidates = extname(base)
    ? [base]
    : [base, join(base, "index.html"), `${base}.html`];

  for (const candidate of candidates) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  const file = await resolveFile(pathname);

  if (!file) {
    try {
      const body = await readFile(join(ROOT, "404.html"));
      response.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      response.end(body);
    } catch {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("Not found");
    }
    return;
  }

  response.writeHead(200, {
    "content-type": MIME[extname(file)] ?? "application/octet-stream",
    // The service worker and the export both assume the files are current.
    "cache-control": "no-store",
  });
  response.end(await readFile(file));
}).listen(PORT, () => {
  console.log(`serving out/ on http://localhost:${PORT}`);
});

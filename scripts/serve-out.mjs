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
import { brotliCompress, gzip } from "node:zlib";
import { promisify } from "node:util";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

/** MIME types worth compressing; Netlify serves these as br/gzip in production. */
const COMPRESSIBLE = new Set([
  "text/html; charset=utf-8",
  "text/javascript; charset=utf-8",
  "text/css; charset=utf-8",
  "application/json",
  "application/manifest+json",
  "text/plain; charset=utf-8",
  "image/svg+xml",
]);

/** path -> { br, gzip } so repeat measurements don't re-compress per request. */
const compressedCache = new Map();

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

  const type = MIME[extname(file)] ?? "application/octet-stream";
  const headers = {
    "content-type": type,
    // The service worker and the export both assume the files are current.
    "cache-control": "no-store",
  };

  let body = await readFile(file);
  const accept = request.headers["accept-encoding"] ?? "";
  if (COMPRESSIBLE.has(type) && (accept.includes("br") || accept.includes("gzip"))) {
    // Keyed by path+mtime: `out/` is rebuilt between runs, and a long-lived
    // server (Playwright reuses it) must never serve a stale build.
    const { mtimeMs } = await stat(file);
    const cacheKey = `${file}@${mtimeMs}`;
    let cached = compressedCache.get(cacheKey);
    if (!cached) {
      compressedCache.clear();
      cached = {
        br: await brotli(body),
        gzip: await gz(body),
      };
      compressedCache.set(cacheKey, cached);
    }
    if (accept.includes("br")) {
      headers["content-encoding"] = "br";
      body = cached.br;
    } else {
      headers["content-encoding"] = "gzip";
      body = cached.gzip;
    }
  }

  response.writeHead(200, headers);
  response.end(body);
}).listen(PORT, () => {
  console.log(`serving out/ on http://localhost:${PORT}`);
});

import { defineConfig } from "@playwright/test";

/**
 * End-to-end suite (§12).
 *
 * Runs against the **built static export** served by `scripts/serve-out.mjs`, not
 * the dev server: the shipped artifact is what a static host serves, it includes
 * the service worker, and it exercises the `trailingSlash` routing. `out/` must
 * exist, which is why the npm script builds first.
 *
 * 390×844 is the design's reference phone viewport (§6, §12).
 */
const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  // Each test gets a fresh browser context, and therefore a fresh IndexedDB, so
  // they are independent — but the seed runs on first paint, so keep them serial
  // to avoid four Chromium instances competing on a laptop.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium-mobile", use: { browserName: "chromium" } }],
  webServer: {
    command: "node scripts/serve-out.mjs",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});

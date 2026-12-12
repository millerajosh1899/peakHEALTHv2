import { expect, test } from "@playwright/test";

/**
 * §12 Phase 5: `/coach` on a fresh device is local-only, so it offers the
 * connect step instead of a question box — no server, no network.
 *
 * A fresh browser context means an empty IndexedDB, so `meta` has no address,
 * no token and the default storage mode.
 */
test("coach in local mode shows the connect message", async ({ page }) => {
  await page.goto("/coach/");

  await expect(page.getByRole("heading", { name: "Coach" })).toBeVisible();
  await expect(
    page.getByText(
      "Connect your home server in Settings, under Data management, to use Coach",
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Data management" })).toBeVisible();
  await expect(page.getByLabel("Question")).toHaveCount(0);
});

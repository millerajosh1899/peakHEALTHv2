import { expect, test } from "@playwright/test";

/**
 * §12: the end-to-end path — start → log → finish → history → analytics.
 *
 * This runs against a **fresh browser context**, so IndexedDB is empty and the
 * app's first paint performs its one-time seed. The seed creates gyms, equipment,
 * muscle groups, rep types and plates but **no exercises**, so the flow creates one
 * through the Exercise Library first — which also covers the Settings CRUD path.
 *
 * Every locator here is by accessible role or label, so the same assertions double
 * as a smoke test for the a11y wiring.
 */

test("start → log → finish → history → analytics", async ({ page }) => {
  // ---- Dashboard: first paint seeds the database, then the shell renders.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "PeakHealth" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start workout" })).toBeVisible();

  // ---- Settings → Exercise Library: create the movement the workout will use.
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.getByRole("button", { name: /Exercise Library/ }).click();
  await page.getByRole("button", { name: "New" }).click();

  await page.getByLabel("Name", { exact: true }).fill("Barbell Back Squat");
  await page.getByRole("button", { name: "Create exercise" }).click();

  // The library list now shows it.
  await expect(page.getByText("Barbell Back Squat").first()).toBeVisible();

  // ---- Start a workout.
  await page.goto("/workout/start/");
  await expect(page.getByRole("heading", { name: "Start workout" })).toBeVisible();
  await page.getByRole("button", { name: "Begin workout" }).click();
  await expect(page).toHaveURL(/\/workout\/live\/$/);

  // ---- Add the exercise to the live workout.
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder("Search exercises…").fill("Squat");
  await page.getByRole("button", { name: /Barbell Back Squat/ }).click();
  await page.getByRole("button", { name: /Add 1 exercise/ }).click();

  // The exercise card is added collapsed, so expand it before logging.
  await page.getByRole("button", { name: /Barbell Back Squat/ }).click();
  await expect(page.getByText("No sets yet. Add one to start logging.")).toBeVisible();

  // ---- Log a set.
  await page.getByRole("button", { name: "Add set" }).click();
  await page.getByLabel("Weight for set 1", { exact: true }).fill("225");
  await page.getByLabel("Reps for set 1", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Complete set 1" }).click();

  // The header's completed/total counter updates to 1/1.
  await expect(page.getByText("1/1", { exact: true })).toBeVisible();

  // ---- Finish.
  await page.getByRole("button", { name: "Finish" }).click();
  // The summary route carries the workout id as a query parameter.
  await expect(page).toHaveURL(/\/workout\/summary\//);
  await expect(page.getByText("Totals")).toBeVisible();

  // ---- History shows the finished workout.
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByText("1 workout", { exact: true })).toBeVisible();

  // ---- Analytics renders with the workout present.
  await page.getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  await expect(page.getByText("Exercise Progress")).toBeVisible();
});

test("data survives a reload (local-first)", async ({ page }) => {
  // A second context, so this is a genuinely empty database again.
  await page.goto("/workout/start/");
  await page.getByRole("button", { name: "Begin workout" }).click();
  await expect(page).toHaveURL(/\/workout\/live\/$/);

  await page.reload();

  // The live workout is still there, because it is in IndexedDB.
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add exercise" })).toBeVisible();
});

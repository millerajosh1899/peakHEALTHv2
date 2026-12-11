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
  await expect(page.getByRole("link", { name: /PeakHealth/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start New Workout" })).toBeVisible();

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

  // ---- Add the exercise. §7.5: one tap adds it and closes the picker; §7.3: its
  // first set (a warm-up) is already there and the card opens expanded.
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder("Search exercises…").fill("Squat");
  await page.getByRole("button", { name: /Barbell Back Squat/ }).click();

  await expect(page.getByText("0/1 sets")).toBeVisible();
  await expect(page.getByLabel("Set type for set 1")).toBeVisible();
  await expect(
    page.getByLabel("Set type for set 1").locator("option:checked"),
  ).toHaveText("Warm-up");

  // ---- Log a set.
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

  // ---- Analytics renders with the workout present (Overview tab first).
  await page.getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  // Overview shows the high-level KPI cards.
  await expect(page.getByText("PRs", { exact: true })).toBeVisible();
  // Drill into the Exercise tab for the progress chart.
  await page.getByRole("button", { name: "Exercise" }).click();
  await expect(page.getByText("Exercise Progress")).toBeVisible();
});

test("exercise picker filters are single-select searchable dropdowns", async ({
  page,
}) => {
  // Start a workout with no split day, so the muscle-group filter falls back to
  // all muscle groups (there is no focus to scope to).
  await page.goto("/workout/start/");
  await page.getByLabel("Gym", { exact: true }).selectOption({ label: "Home Gym" });
  await page.getByRole("button", { name: "Begin workout" }).click();
  await expect(page).toHaveURL(/\/workout\/live\/$/);

  await page.getByRole("button", { name: "Add exercise" }).click();
  await expect(page.getByRole("heading", { name: "Add exercises" })).toBeVisible();

  // Equipment is single-select and starts at "All equipment".
  await expect(page.getByLabel("Equipment")).toContainText("All equipment");

  // Picking an equipment replaces any previous choice.
  await page.getByLabel("Equipment").click();
  await page.getByRole("option", { name: "Cable" }).click();
  await expect(page.getByLabel("Equipment")).toHaveText("Cable");

  // Type is a searchable single-select.
  await page.getByLabel("Type").click();
  await page.getByPlaceholder("Search…", { exact: true }).fill("card");
  await page.getByRole("option", { name: "Cardio" }).click();
  await expect(page.getByLabel("Type")).toContainText("Cardio");

  // Muscle group is single-select; picking one replaces any prior choice.
  await page.getByLabel("Muscle group").click();
  await page.getByPlaceholder("Search…", { exact: true }).fill("chest");
  await page.getByRole("option", { name: "Chest" }).click();
  await expect(page.getByLabel("Muscle group")).toContainText("Chest");
});

test("set row fits on one line: set type, reps, weight, calculator", async ({
  page,
}) => {
  // Create an exercise with the plate calculator on, so the calculator button shows.
  await page.goto("/");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Exercise Library/ }).click();
  await page.getByRole("button", { name: "New" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Barbell Bench Press");
  await page.getByRole("switch", { name: /plate calculator/i }).click();
  await page.getByRole("button", { name: "Create exercise" }).click();
  // Wait for the write before navigating, or the reload can abort it.
  await expect(page.getByText("Barbell Bench Press").first()).toBeVisible();

  await page.goto("/workout/start/");
  await page.getByRole("button", { name: "Begin workout" }).click();
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder("Search exercises…").fill("Bench");
  await page.getByRole("button", { name: /Barbell Bench Press/ }).click();

  // §7.3: the card opens expanded with its first set already there (a warm-up); the
  // type is a dropdown, not a tap-to-cycle chip.
  const setType = page.getByLabel("Set type for set 1");
  await expect(setType).toBeVisible();
  await expect(setType.locator("option:checked")).toHaveText("Warm-up");
  await setType.selectOption({ label: "Drop Set" });
  await expect(setType.locator("option:checked")).toHaveText("Drop Set");

  // A later set copies the previous set's type.
  await page.getByRole("button", { name: "Add set" }).click();
  await expect(
    page.getByLabel("Set type for set 2").locator("option:checked"),
  ).toHaveText("Drop Set");

  // The two boxes are captioned so weight and reps are distinguishable.
  const weightCaption = page
    .getByLabel("Weight for set 1", { exact: true })
    .locator("..")
    .locator("span")
    .first();
  const repsCaption = page
    .getByLabel("Reps for set 1", { exact: true })
    .locator("..")
    .locator("span")
    .first();
  await expect(weightCaption).toHaveText("Weight");
  await expect(repsCaption).toHaveText("Reps");

  // Weight and reps are plain text boxes — the ± steppers are gone.
  await expect(page.getByRole("button", { name: "Increase Weight for set 1" })).toHaveCount(0);
  await page.getByLabel("Weight for set 1", { exact: true }).fill("135");
  await page.getByLabel("Reps for set 1", { exact: true }).fill("8");
  await expect(page.getByLabel("Weight for set 1", { exact: true })).toHaveValue("135");

  // Everything sits on one line, in the order: set type, reps, weight, calculator.
  const repsBox = await page.getByLabel("Reps for set 1", { exact: true }).boundingBox();
  const weightBox = await page.getByLabel("Weight for set 1", { exact: true }).boundingBox();
  const calcBox = await page
    .getByRole("button", { name: "Open plate calculator for set 1" })
    .boundingBox();
  if (!repsBox || !weightBox || !calcBox) throw new Error("set row controls not visible");
  expect(repsBox.x).toBeLessThan(weightBox.x);
  expect(weightBox.x).toBeLessThan(calcBox.x);
  expect(Math.abs(repsBox.y - weightBox.y)).toBeLessThan(1);

  // Tapping a field selects its value, so the next keystroke overwrites it (D-26).
  await page.getByLabel("Weight for set 1", { exact: true }).blur();
  await page.getByLabel("Weight for set 1", { exact: true }).click();
  await page.keyboard.press("2");
  await expect(page.getByLabel("Weight for set 1", { exact: true })).toHaveValue("2");
});

test("exercise history opens from a live workout with PRs and past sessions", async ({
  page,
}) => {
  // A movement to build history for.
  await page.goto("/");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Exercise Library/ }).click();
  await page.getByRole("button", { name: "New" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Barbell Row");
  await page.getByRole("button", { name: "Create exercise" }).click();
  await expect(page.getByText("Barbell Row").first()).toBeVisible();

  // Session 1: one working set (so it earns a PR), then finish.
  await page.goto("/workout/start/");
  await page.getByRole("button", { name: "Begin workout" }).click();
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder("Search exercises…").fill("Row");
  await page.getByRole("button", { name: /Barbell Row/ }).click();
  await page.getByLabel("Set type for set 1").selectOption({ label: "Working Set" });
  await page.getByLabel("Weight for set 1", { exact: true }).fill("185");
  await page.getByLabel("Reps for set 1", { exact: true }).fill("8");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\/workout\/summary\//);

  // Session 2: the card shows no PRs of its own any more.
  await page.goto("/workout/start/");
  await page.getByRole("button", { name: "Begin workout" }).click();
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByPlaceholder("Search exercises…").fill("Row");
  await page.getByRole("button", { name: /Barbell Row/ }).click();

  // D-25: the History button lives in the header, so it survives collapsing the card.
  await page.getByRole("button", { name: /0\/1 sets/ }).click();
  await expect(page.getByLabel("Set type for set 1")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "History" })).toBeVisible();
  await expect(page.getByText("Best at Overall")).toHaveCount(0);

  // §7.3/D-25: History opens the sheet, which leads with the PRs and then lists
  // the past sessions.
  await page.getByRole("button", { name: "History" }).click();
  const sheet = page.getByRole("dialog", { name: "Barbell Row" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Best at Overall");
  await expect(sheet).toContainText("Past sessions");
  await expect(sheet).toContainText(/185\s*×\s*8/);
  await expect(sheet).toContainText("No gym · Custom");
});

test("supersets: create, round-robin, auto-complete", async ({ page }) => {
  // Three movements to build a superset from.
  await page.goto("/");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Exercise Library/ }).click();
  for (const name of ["Bench Press", "Barbell Row", "Cable Fly"]) {
    await page.getByRole("button", { name: "New" }).click();
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Create exercise" }).click();
    await expect(page.getByText(name).first()).toBeVisible();
  }

  await page.goto("/workout/start/");
  await page.getByRole("button", { name: "Begin workout" }).click();
  await expect(page).toHaveURL(/\/workout\/live\/$/);

  // §7.3: start a superset of two exercises, two rounds each.
  await page.getByRole("button", { name: "New superset" }).click();
  await page.getByRole("button", { name: /Bench Press/ }).click();
  await page.getByRole("button", { name: /Barbell Row/ }).click();
  await page.getByLabel("Rounds").fill("2");
  await page.getByRole("button", { name: "Create superset" }).click();

  // A superset block, with the first member's sets typed "Super Set" (no warm-up).
  await expect(page.getByRole("button", { name: "Complete superset" })).toBeVisible();
  await expect(
    page.getByLabel("Set type for set 1").locator("option:checked"),
  ).toHaveText("Super Set");

  // The block collapses to one header row that still says it is a superset.
  const blockHeader = page.getByRole("button", { name: /Bench Press \+ Barbell Row/ });
  await blockHeader.click();
  await expect(page.getByLabel("Set type for set 1")).toHaveCount(0);
  await expect(page.getByText("Superset", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete superset" })).toBeVisible();
  await blockHeader.click();
  await expect(page.getByLabel("Set type for set 1")).toBeVisible();

  // §7.3: completing a set round-robins through the superset, wrapping to the
  // first exercise for the next round, then auto-completes when nothing is left.
  // Round 1: Bench -> Row (the next member's set is blank).
  await page.getByLabel("Weight for set 1", { exact: true }).fill("135");
  await page.getByRole("button", { name: "Complete set 1" }).click();
  await expect(page.getByLabel("Weight for set 1", { exact: true })).toHaveValue("0");
  await page.getByLabel("Weight for set 1", { exact: true }).fill("95");
  await page.getByRole("button", { name: "Complete set 1" }).click();

  // Wrapped back to the first exercise (its completed set 1 still reads 135).
  await expect(page.getByLabel("Weight for set 1", { exact: true })).toHaveValue("135");

  // Round 2.
  await page.getByLabel("Weight for set 2", { exact: true }).fill("140");
  await page.getByRole("button", { name: "Complete set 2" }).click();
  await expect(page.getByLabel("Weight for set 2", { exact: true })).toHaveValue("0");
  await page.getByLabel("Weight for set 2", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Complete set 2" }).click();

  // No incomplete sets remain, so the superset auto-completed.
  await expect(page.getByText("2/2 sets").first()).toBeVisible();
  await expect(page.getByText("2/2 sets").nth(1)).toBeVisible();
  await expect(page.locator('[aria-label="Superset complete"]')).toBeVisible();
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

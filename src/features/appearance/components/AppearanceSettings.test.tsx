import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getCoachEnabled } from "@/lib/meta";
import { AppearanceSettings } from "./AppearanceSettings";

/**
 * §7.9: the one switch for Coach and Planner. It is local to the device, so the
 * check is the `meta` value the nav reads.
 */
beforeEach(async () => {
  await db.delete();
  await db.open();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("the Coach and Planner switch", () => {
  it("is on by default", async () => {
    expect(await getCoachEnabled()).toBe(true);
  });

  it("turns Coach and Planner off, and writes it down", async () => {
    render(<AppearanceSettings />);

    const toggle = await screen.findByRole("switch", { name: "Show Coach and Planner" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(toggle);

    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
    expect(await getCoachEnabled()).toBe(false);
  });
});

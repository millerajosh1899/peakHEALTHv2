import { describe, expect, it } from "vitest";
import { visibleNavItems } from "./nav-items";

/**
 * §6/§7.9: Coach and Planner are always available; the Appearance switch is the
 * only thing that takes them out of the nav.
 */
describe("visibleNavItems", () => {
  it("shows Coach and Planner by default", () => {
    expect(visibleNavItems(true).map((item) => item.label)).toEqual([
      "Dashboard",
      "History",
      "Coach",
      "Analytics",
      "Settings",
    ]);
  });

  it("leaves Coach out, and nothing else, when the switch is off", () => {
    expect(visibleNavItems(false).map((item) => item.label)).toEqual([
      "Dashboard",
      "History",
      "Analytics",
      "Settings",
    ]);
  });
});

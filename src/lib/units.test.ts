import { describe, expect, it } from "vitest";
import {
  formatWeight,
  formatWeightValue,
  fromDisplayWeight,
  kgToLbs,
  lbsToKg,
  roundForDisplay,
  stepWeightInLbs,
  toDisplayWeight,
} from "./units";

describe("units (AD-7: stored in lbs, converted for display only)", () => {
  it("round-trips lbs through kg without drift beyond display precision", () => {
    expect(kgToLbs(lbsToKg(225))).toBeCloseTo(225, 10);
  });

  it("converts 225 lbs to 102.1 kg (kg is shown to 0.1)", () => {
    expect(formatWeight(225, "kg")).toBe("102.1");
  });

  it("leaves a stored lbs value untouched in lbs", () => {
    expect(formatWeight(225, "lbs")).toBe("225");
  });

  it("trims the trailing .0 for lbs so 225 reads as '225', not '225.0'", () => {
    expect(formatWeightValue(225, "lbs")).toBe("225");
    expect(formatWeightValue(227.5, "lbs")).toBe("227.5");
  });

  it("always keeps one decimal for kg", () => {
    expect(formatWeightValue(100, "kg")).toBe("100.0");
    // 102.05 is not exactly representable in binary floating point, so use a
    // value that is unambiguous at one decimal place.
    expect(formatWeightValue(102.06, "kg")).toBe("102.1");
  });

  it("rounds to the precision the unit is displayed at", () => {
    expect(roundForDisplay(102.0582, "kg")).toBe(102.1);
    expect(roundForDisplay(102.04, "kg")).toBe(102.0);
  });

  it("converts a user-entered display value back to lbs", () => {
    expect(fromDisplayWeight(102.1, "kg")).toBeCloseTo(225.08, 1);
    expect(fromDisplayWeight(225, "lbs")).toBe(225);
  });

  it("steps weight by the smallest plate increment in display units", () => {
    expect(stepWeightInLbs(225, 5, 1, "lbs")).toBe(230);
    expect(stepWeightInLbs(225, 5, -1, "lbs")).toBe(220);
    // In kg the step is applied in kg, then converted back to lbs.
    expect(toDisplayWeight(stepWeightInLbs(100, 2.5, 1, "kg"), "kg")).toBeCloseTo(47.9, 1);
  });

  it("never steps below zero", () => {
    expect(stepWeightInLbs(0, 5, -1, "lbs")).toBe(0);
  });
});

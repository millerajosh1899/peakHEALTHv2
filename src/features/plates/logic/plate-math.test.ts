import { describe, expect, it } from "vitest";
import {
  computePlateTotal,
  computePlateWeight,
  countPlatesPerSide,
  emptyPlateConfig,
  smallestPlateStep,
  solvePlates,
  withPlateCount,
} from "./plate-math";

const STANDARD = [45, 35, 25, 10, 5, 2.5];

describe("computePlateTotal (AD-11)", () => {
  it("doubles the per-side load and adds the bar", () => {
    // 45 per side, per_side, 45 lb bar => 45 + 45*2 = 135
    expect(
      computePlateTotal({ bar: 45, mode: "per_side", plates: { "45": 1 } }),
    ).toBe(135);
  });

  it("does not double in total mode", () => {
    expect(computePlateTotal({ bar: 45, mode: "total", plates: { "45": 1 } })).toBe(90);
  });

  it("sums several plate denominations", () => {
    // 225 = 45 bar + 2x(45+45)  => two 45s per side
    expect(
      computePlateTotal({ bar: 45, mode: "per_side", plates: { "45": 2 } }),
    ).toBe(225);
    // 45 bar + 2x(45 + 25 + 2.5) = 45 + 145 = 190
    expect(
      computePlateTotal({ bar: 45, mode: "per_side", plates: { "45": 1, "25": 1, "2.5": 1 } }),
    ).toBe(190);
  });

  it("handles an empty bar", () => {
    expect(computePlateTotal(emptyPlateConfig(45, "per_side"))).toBe(45);
    expect(computePlateWeight(emptyPlateConfig(45, "per_side"))).toBe(0);
  });

  it("avoids floating-point drift with 2.5s", () => {
    // 45 + 2x(2.5 x 3) = 45 + 15 = 60
    expect(
      computePlateTotal({ bar: 45, mode: "per_side", plates: { "2.5": 3 } }),
    ).toBe(60);
  });

  it("counts plates on one side only", () => {
    expect(
      countPlatesPerSide({ bar: 45, mode: "per_side", plates: { "45": 2, "10": 1 } }),
    ).toBe(3);
  });
});

describe("smallestPlateStep (§7.3)", () => {
  it("is the smallest plate doubled in per-side mode", () => {
    expect(smallestPlateStep(STANDARD, "per_side")).toBe(5);
  });

  it("is the smallest plate in total mode", () => {
    expect(smallestPlateStep(STANDARD, "total")).toBe(2.5);
  });

  it("is 0 when no plates are configured", () => {
    expect(smallestPlateStep([], "per_side")).toBe(0);
  });
});

describe("solvePlates", () => {
  it("solves a classic 225 lb squat exactly", () => {
    const solution = solvePlates(225, 45, STANDARD, "per_side");
    expect(solution.exact).toBe(true);
    expect(solution.plates).toEqual({ "45": 2 });
  });

  it("solves 190 lb exactly using multiple denominations", () => {
    const solution = solvePlates(190, 45, STANDARD, "per_side");
    expect(solution.exact).toBe(true);
    expect(computePlateTotal({ bar: 45, mode: "per_side", plates: solution.plates })).toBe(190);
  });

  it("solves total mode without doubling", () => {
    const solution = solvePlates(135, 45, STANDARD, "total");
    expect(solution.exact).toBe(true);
    expect(solution.plates).toEqual({ "45": 2 });
  });

  it("reports the remainder when the target is unreachable", () => {
    // 45 bar + 2x45 = 135; 137 is 1 lb short per side, below the 2.5 lb plate.
    const solution = solvePlates(137, 45, STANDARD, "per_side");
    expect(solution.exact).toBe(false);
    expect(solution.remainder).toBeGreaterThan(0);
    expect(computePlateTotal({ bar: 45, mode: "per_side", plates: solution.plates })).toBe(135);
  });

  it("returns an empty solution for a target at or below the bar", () => {
    expect(solvePlates(45, 45, STANDARD, "per_side").exact).toBe(true);
    expect(solvePlates(45, 45, STANDARD, "per_side").plates).toEqual({});
    expect(solvePlates(20, 45, STANDARD, "per_side").plates).toEqual({});
  });

  it("round-trips: solving then totalling returns the original target", () => {
    for (const target of [95, 115, 135, 155, 185, 205, 225, 275, 315]) {
      const solution = solvePlates(target, 45, STANDARD, "per_side");
      expect(solution.exact).toBe(true);
      expect(
        computePlateTotal({ bar: 45, mode: "per_side", plates: solution.plates }),
      ).toBe(target);
    }
  });
});

describe("withPlateCount", () => {
  it("sets a count without mutating the original config", () => {
    const before = emptyPlateConfig(45, "per_side");
    const after = withPlateCount(before, 45, 2);
    expect(before.plates).toEqual({});
    expect(after.plates).toEqual({ "45": 2 });
  });

  it("removes a plate when its count reaches zero", () => {
    const config = withPlateCount(emptyPlateConfig(45, "per_side"), 45, 2);
    expect(withPlateCount(config, 45, 0).plates).toEqual({});
  });
});

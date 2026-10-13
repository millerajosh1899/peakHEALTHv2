import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTERS,
  clearFilter,
  countActiveFilters,
  hasActiveFilters,
  type HistoryFilters,
} from "./filters";

function withFilters(overrides: Partial<HistoryFilters>): HistoryFilters {
  return { ...EMPTY_FILTERS, ...overrides };
}

/** The active-filter chips and the filter button's badge (§7.7). */
describe("filter bookkeeping", () => {
  it("counts active filters", () => {
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
    expect(countActiveFilters(withFilters({ gymId: "g", hasPr: true }))).toBe(2);
    expect(
      countActiveFilters(
        withFilters({
          from: "2026-03-01",
          to: "2026-03-31",
          gymId: "g",
          splitDayId: "d",
          exerciseId: "e",
          muscleGroupId: "m",
          hasPr: true,
        }),
      ),
    ).toBe(7);
  });

  it("reports whether any filter is active", () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasActiveFilters(withFilters({ hasPr: true }))).toBe(true);
    expect(hasActiveFilters(withFilters({ from: "2026-03-01" }))).toBe(true);
  });

  it("clears one filter at a time, leaving the rest alone", () => {
    const filters = withFilters({ gymId: "g", hasPr: true, from: "2026-03-01" });
    const cleared = clearFilter(filters, "gymId");
    expect(cleared.gymId).toBeNull();
    expect(cleared.hasPr).toBe(true);
    expect(cleared.from).toBe("2026-03-01");
  });

  it("resets the boolean filter to false rather than null", () => {
    expect(clearFilter(withFilters({ hasPr: true }), "hasPr").hasPr).toBe(false);
  });

  it("does not mutate the input when clearing", () => {
    const filters = withFilters({ gymId: "g" });
    clearFilter(filters, "gymId");
    expect(filters.gymId).toBe("g");
  });
});

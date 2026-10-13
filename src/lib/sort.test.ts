import { describe, expect, it } from "vitest";
import {
  compareAlphabetical,
  findByName,
  nameEquals,
  sortByName,
  sortByNumber,
} from "./sort";

describe("sort (AD-11: dropdowns sort alphabetically, case-insensitively)", () => {
  it("orders case-insensitively", () => {
    expect(compareAlphabetical("apple", "Banana")).toBeLessThan(0);
    expect(compareAlphabetical("Banana", "apple")).toBeGreaterThan(0);
    expect(compareAlphabetical("Bench", "bench")).toBe(0);
  });

  it("sorts a list without mutating the input", () => {
    const input = ["Squat", "bench press", "Deadlift"];
    const sorted = sortByName(input, (name) => name);
    expect(sorted).toEqual(["bench press", "Deadlift", "Squat"]);
    expect(input).toEqual(["Squat", "bench press", "Deadlift"]);
  });

  it("sorts the seeded muscle groups as a lifter expects", () => {
    const groups = [
      { name: "Triceps" },
      { name: "Back" },
      { name: "Quads" },
      { name: "Biceps" },
    ];
    expect(sortByName(groups, (group) => group.name).map((group) => group.name)).toEqual([
      "Back",
      "Biceps",
      "Quads",
      "Triceps",
    ]);
  });

  it("compares names case-insensitively for the unique-per-user rule", () => {
    expect(nameEquals("Bench Press", "bench press")).toBe(true);
    expect(nameEquals("Bench Press", "Incline Press")).toBe(false);
  });

  it("finds an item by name regardless of case", () => {
    const items = [{ name: "Dumbbell" }, { name: "Cable" }];
    expect(findByName(items, "CABLE", (item) => item.name)).toEqual({ name: "Cable" });
    expect(findByName(items, "Barbell", (item) => item.name)).toBeUndefined();
  });

  it("sorts by number, breaking ties by name", () => {
    const plates = [
      { weight: 25, name: "b" },
      { weight: 45, name: "a" },
      { weight: 25, name: "a" },
    ];
    expect(
      sortByNumber(
        plates,
        (plate) => plate.weight,
        (plate) => plate.name,
      ).map((plate) => `${plate.weight}${plate.name}`),
    ).toEqual(["25a", "25b", "45a"]);
  });
});

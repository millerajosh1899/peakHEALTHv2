import { describe, expect, it } from "vitest";
import { buildWorkoutTitle, focusLabelFromTitle } from "./title";

describe("buildWorkoutTitle (§8.1)", () => {
  it("formats as '{focus} - M/D' to match the legacy format", () => {
    expect(buildWorkoutTitle("Push", new Date(2026, 2, 4, 18, 0))).toBe("Push - 3/4");
  });

  it("does not zero-pad the month or day", () => {
    expect(buildWorkoutTitle("Legs", new Date(2026, 10, 9, 18, 0))).toBe("Legs - 11/9");
  });

  it("falls back to Custom for an empty focus", () => {
    expect(buildWorkoutTitle("   ", new Date(2026, 2, 4))).toBe("Custom - 3/4");
  });

  it("keeps a custom free-text focus", () => {
    expect(buildWorkoutTitle("Arms + Core", new Date(2026, 0, 1))).toBe("Arms + Core - 1/1");
  });
});

describe("focusLabelFromTitle (used by the CSV importer)", () => {
  it("strips a trailing date suffix", () => {
    expect(focusLabelFromTitle("Push - 3/4")).toBe("Push");
  });

  it("strips the suffix even with loose spacing", () => {
    expect(focusLabelFromTitle("Pull-3/4")).toBe("Pull");
    expect(focusLabelFromTitle("Legs  -  12/31")).toBe("Legs");
  });

  it("leaves a title with no date suffix intact", () => {
    expect(focusLabelFromTitle("Upper Body")).toBe("Upper Body");
  });

  it("does not strip a date that is not at the end", () => {
    expect(focusLabelFromTitle("3/4 Push")).toBe("3/4 Push");
  });

  it("falls back to Custom when the title is only a date", () => {
    expect(focusLabelFromTitle(" - 3/4")).toBe("Custom");
  });

  it("round-trips with buildWorkoutTitle", () => {
    const title = buildWorkoutTitle("Shoulders", new Date(2026, 5, 15));
    expect(focusLabelFromTitle(title)).toBe("Shoulders");
  });
});

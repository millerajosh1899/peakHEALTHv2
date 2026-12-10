import { describe, expect, it } from "vitest";
import { planMinutesFromText, planSuggestionLabel } from "./planIntent";
import { DEFAULT_REQUEST, sanitiseRequest, writeLastRequest, readLastRequest } from "./request";

/**
 * P5.3: the chat chip is a shortcut, never an automatic action. These cases pin
 * when it appears, and the label it shows.
 */
describe("planMinutesFromText", () => {
  it("finds the length in the brief's example", () => {
    expect(planMinutesFromText("plan me 40 minutes")).toBe(40);
  });

  it("reads short units and a bare number", () => {
    expect(planMinutesFromText("Plan 30 min")).toBe(30);
    expect(planMinutesFromText("plan 75")).toBe(75);
    expect(planMinutesFromText("PLANNING 90 mins please")).toBe(90);
  });

  it("turns hours into minutes", () => {
    expect(planMinutesFromText("plan me 1 hour")).toBe(60);
    expect(planMinutesFromText("plan a 1.5 hour session")).toBe(null);
    expect(planMinutesFromText("plan 2 hrs")).toBe(120);
  });

  it("ignores a message that does not ask for a plan", () => {
    expect(planMinutesFromText("how is my squat going?")).toBe(null);
    expect(planMinutesFromText("I did 3 sets of 10 today")).toBe(null);
    expect(planMinutesFromText("is that plant based protein ok")).toBe(null);
  });

  it("ignores a length outside the form's range", () => {
    expect(planMinutesFromText("plan 10 minutes")).toBe(null);
    expect(planMinutesFromText("plan 240 minutes")).toBe(null);
  });

  it("ignores a plan question with no length", () => {
    expect(planMinutesFromText("can you plan my week?")).toBe(null);
  });
});

describe("planSuggestionLabel", () => {
  it("names the minutes", () => {
    expect(planSuggestionLabel(40)).toBe("Build a 40-min plan");
  });
});

describe("the chip's pre-fill", () => {
  it("keeps the remembered focus and energy, and sets the minutes", () => {
    window.localStorage.clear();
    const remembered = sanitiseRequest({ ...DEFAULT_REQUEST, focus: "push", energy: "low" });
    writeLastRequest(remembered);

    writeLastRequest({ ...readLastRequest(), minutes: 40 });

    const stored = readLastRequest();
    expect(stored.minutes).toBe(40);
    expect(stored.focus).toBe("push");
    expect(stored.energy).toBe("low");
  });
});

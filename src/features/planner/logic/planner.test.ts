import { afterEach, describe, expect, it } from "vitest";
import type { Plan } from "@/lib/sync/apiTypes";
import {
  adherenceLabel,
  e1rmLabel,
  loadSourceLabel,
  minutesLine,
  normalisePlanUnits,
  planWeightToLbs,
  repRangeLabel,
  sourceLabel,
  statusLabel,
  weightLabel,
} from "../logic/format";
import {
  changeSets,
  changeWeight,
  removeExercise,
  replaceExercise,
  totalPlannedSets,
} from "../logic/planEdit";
import { toPlannedWorkout } from "../logic/planWorkout";
import {
  DEFAULT_REQUEST,
  LAST_REQUEST_KEY,
  clampMinutes,
  readLastRequest,
  requestForSubmit,
  sanitiseRequest,
  writeLastRequest,
} from "../logic/request";

function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: "plan-1",
    createdAt: "2026-12-09T08:00:00.000Z",
    source: "engine",
    title: "Push day",
    focusSummary: "Chest and triceps",
    rationale: "Bench is moving.",
    nextStep: "Add 5 lbs next week.",
    estimatedMinutes: 44,
    request: { minutes: 45, focus: "auto", energy: "normal", avoid: [] },
    blocks: [
      {
        kind: "single",
        restSeconds: 120,
        estimatedMinutes: 25,
        exercises: [
          {
            exerciseId: "ex-1",
            exerciseName: "Bench Press",
            role: "primary",
            sets: 3,
            repMin: 8,
            repMax: 10,
            weight: 135,
            weightUnit: "lb",
            loadSource: "progression",
            loadReason: "Up from 130.",
            why: "Main lift.",
            lastPerformance: { date: "2026-12-02", summary: "130 × 8" },
            e1rmEstimate: 171,
          },
        ],
      },
      {
        kind: "superset",
        restSeconds: 60,
        estimatedMinutes: 12,
        exercises: [
          {
            exerciseId: "ex-2",
            exerciseName: "Cable Fly",
            role: "accessory",
            sets: 2,
            repMin: 12,
            repMax: 15,
            weight: null,
            weightUnit: "lb",
            loadSource: "athlete_choice",
            loadReason: "",
            why: "",
            lastPerformance: null,
            e1rmEstimate: null,
          },
          {
            exerciseId: "ex-3",
            exerciseName: "Dip",
            role: "accessory",
            sets: 2,
            repMin: 8,
            repMax: 12,
            weight: 0,
            weightUnit: "lb",
            loadSource: "bodyweight",
            loadReason: "Bodyweight.",
            why: "",
            lastPerformance: null,
            e1rmEstimate: null,
          },
        ],
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  window.localStorage.clear();
});

describe("the request form", () => {
  it("clamps minutes and rejects values outside the lists", () => {
    expect(clampMinutes(7)).toBe(15);
    expect(clampMinutes(999)).toBe(120);
    expect(clampMinutes(Number.NaN)).toBe(45);

    const safe = sanitiseRequest({ minutes: 400, focus: "back", energy: "huge", avoid: "no" });
    expect(safe.minutes).toBe(120);
    expect(safe.focus).toBe("auto");
    expect(safe.energy).toBe("normal");
    expect(safe.avoid).toEqual([]);
  });

  it("trims the note and drops it when it is empty", () => {
    expect(requestForSubmit({ ...DEFAULT_REQUEST, note: "   " }).note).toBeUndefined();
    expect(requestForSubmit({ ...DEFAULT_REQUEST, note: " busy gym " }).note).toBe("busy gym");
  });

  it("remembers the last request in localStorage, and falls back to 45", () => {
    expect(readLastRequest().minutes).toBe(45);

    writeLastRequest({
      minutes: 60,
      focus: "legs",
      energy: "high",
      avoid: ["ex-1", "squat"],
      note: "no rack",
    });

    expect(JSON.parse(window.localStorage.getItem(LAST_REQUEST_KEY) ?? "{}")).toMatchObject({
      minutes: 60,
      focus: "legs",
    });
    expect(readLastRequest()).toMatchObject({ minutes: 60, focus: "legs", energy: "high" });
  });

  it("ignores a corrupted remembered request", () => {
    window.localStorage.setItem(LAST_REQUEST_KEY, "{not json");
    expect(readLastRequest()).toEqual(DEFAULT_REQUEST);
  });
});

describe("plan formatting", () => {
  it("shows the estimate against the request", () => {
    expect(minutesLine(44, 45)).toBe("44 of 45 min");
    expect(sourceLabel("ai")).toBe("Coach plan");
    expect(sourceLabel("engine")).toBe("Standard plan");
  });

  it("formats a rep range and the load-source chips", () => {
    expect(repRangeLabel(3, 8, 10)).toBe("3 × 8–10");
    expect(repRangeLabel(3, 8, 8)).toBe("3 × 8");
    expect(loadSourceLabel("repeat")).toBe("From history");
    expect(loadSourceLabel("progression")).toBe("From history");
    expect(loadSourceLabel("deload_after_gap")).toBe("Eased back");
    expect(loadSourceLabel("athlete_choice")).toBe("Your choice");
    expect(loadSourceLabel("bodyweight")).toBe("Bodyweight");
  });

  it("names the weight, or says none is set yet", () => {
    const bench = plan().blocks[0].exercises[0];
    const fly = plan().blocks[1].exercises[0];
    const dip = plan().blocks[1].exercises[1];

    expect(weightLabel(bench, "lbs")).toBe("135 lbs");
    // AD-7: kg always keeps one decimal.
    expect(weightLabel({ ...bench, weightUnit: "kg", weight: 60 }, "kg")).toBe("60.0 kg");
    expect(weightLabel(fly, "lbs")).toBe("Pick weight");
    expect(weightLabel(dip, "lbs")).toBe("Bodyweight");
  });

  it("converts a kg plan into the stored unit, and back for display", () => {
    expect(planWeightToLbs(100, "kg")).toBeCloseTo(220.46, 2);
    expect(planWeightToLbs(135, "lb")).toBe(135);
    expect(planWeightToLbs(null, "kg")).toBeNull();

    const kgPlan = plan({
      blocks: [
        {
          kind: "single",
          restSeconds: 90,
          estimatedMinutes: 20,
          exercises: [{ ...plan().blocks[0].exercises[0], weight: 60, weightUnit: "kg" }],
        },
      ],
    });
    const normalised = normalisePlanUnits(kgPlan);
    expect(normalised.blocks[0].exercises[0].weightUnit).toBe("lb");
    expect(normalised.blocks[0].exercises[0].weight).toBeCloseTo(132.28, 2);
  });

  it("labels the estimate, adherence and status", () => {
    expect(e1rmLabel(171, "lbs")).toBe("estimated 171 lbs");
    expect(e1rmLabel(null, "lbs")).toBeNull();
    expect(adherenceLabel(12, 15)).toBe("12 of 15 sets done");
    expect(adherenceLabel(0, 0)).toBeNull();
    expect(adherenceLabel(undefined, 15)).toBeNull();
    expect(statusLabel("started")).toBe("Started");
    expect(statusLabel("completed")).toBe("Done");
  });
});

describe("preview edits", () => {
  it("steps sets within 1..12", () => {
    expect(changeSets(plan(), 0, 0, 1).blocks[0].exercises[0].sets).toBe(4);
    expect(changeSets(plan(), 0, 0, -5).blocks[0].exercises[0].sets).toBe(1);
  });

  it("steps weight and marks it the athlete's choice", () => {
    const heavier = changeWeight(plan(), 0, 0, 1, 5);
    expect(heavier.blocks[0].exercises[0].weight).toBe(140);
    expect(heavier.blocks[0].exercises[0].loadSource).toBe("athlete_choice");

    // No weight yet: the first step gives a number to adjust, never a negative.
    const fromNone = changeWeight(plan(), 1, 0, 1, 5);
    expect(fromNone.blocks[1].exercises[0].weight).toBe(5);
    expect(changeWeight(plan(), 0, 0, -100, 5).blocks[0].exercises[0].weight).toBe(0);
  });

  it("removes an exercise and drops a block left empty", () => {
    const one = removeExercise(plan(), 0, 0);
    expect(one.blocks).toHaveLength(1);
    expect(one.blocks[0].kind).toBe("superset");

    const both = removeExercise(removeExercise(one, 0, 0), 0, 0);
    expect(both.blocks).toHaveLength(0);
  });

  it("replaces an exercise and clears the details that described the old one", () => {
    const next = replaceExercise(plan(), 0, 0, {
      exerciseId: "ex-9",
      exerciseName: "Incline Press",
      weight: null,
      loadSource: "athlete_choice",
      loadReason: "",
    });
    const row = next.blocks[0].exercises[0];
    expect(row.exerciseId).toBe("ex-9");
    expect(row.exerciseName).toBe("Incline Press");
    expect(row.weight).toBeNull();
    expect(row.lastPerformance).toBeNull();
    expect(row.e1rmEstimate).toBeNull();
    expect(row.why).toBe("");
    // The plan's rep range stays: the server did not send a new one.
    expect(row.repMin).toBe(8);
  });

  it("counts the planned sets", () => {
    expect(totalPlannedSets(plan())).toBe(7);
  });
});

describe("the plan as a workout", () => {
  it("keeps supersets together and drops an exercise with no sets", () => {
    const withEmpty = plan();
    withEmpty.blocks[1].exercises[0].sets = 0;

    const { title, exercises, skipped } = toPlannedWorkout(withEmpty);

    expect(title).toBe("Push day");
    expect(skipped).toEqual(["Cable Fly"]);
    expect(exercises).toHaveLength(2);
    expect(exercises[0].supersetKey).toBeNull();
    // The single remaining member of the superset block is not a superset.
    expect(exercises[1].supersetKey).toBeNull();
  });

  it("carries the rep range and the stored weight into every planned set", () => {
    const { exercises } = toPlannedWorkout(plan());
    const bench = exercises[0];

    expect(bench.sets).toHaveLength(3);
    expect(bench.sets[0]).toEqual({
      weight: 135,
      reps: 8,
      targetRepsMin: 8,
      targetRepsMax: 10,
    });
    expect(exercises[1].supersetKey).toBe("block-1");
    expect(exercises[2].supersetKey).toBe("block-1");
  });
});

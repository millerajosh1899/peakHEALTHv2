import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectFormat } from "./detect";
import { importV1Csv } from "./v1-csv";
import { splitV1Csv } from "./v1-csv-parse";
import { expectPlanIsCoherent } from "./test-assertions";
import type { ExistingRows } from "./types";

/**
 * Phase 7's acceptance criterion, CSV half: **the real sample imports cleanly**.
 */
const SAMPLE = join(process.cwd(), "docs/samples", "peakhealth_history_2026-10-13.csv");
const text = readFileSync(SAMPLE, "utf8");
const sections = splitV1Csv(text);

function emptyExisting(): ExistingRows {
  return {
    gyms: [],
    muscleGroups: [],
    equipment: [],
    setTypes: [],
    plates: [],
    exercises: [],
    workouts: [],
    bodyWeights: [],
  };
}

const plan = importV1Csv(sections, emptyExisting(), "replace");

describe("real sample file: v1 CSV", () => {
  it("is detected as a v1 CSV export", () => {
    expect(detectFormat(text)).toBe("v1-csv");
  });

  it("splits both sections", () => {
    expect(sections.bodyWeight.length).toBeGreaterThan(0);
    expect(sections.workoutLog.length).toBeGreaterThan(0);
  });

  it("imports without throwing and produces rows", () => {
    expect(plan.format).toBe("v1-csv");
    expect(plan.workouts.length).toBeGreaterThan(0);
    expect(plan.sets.length).toBeGreaterThan(0);
    expect(plan.bodyWeights.length).toBeGreaterThan(0);
  });

  it("produces a coherent, fully linked plan", () => {
    expectPlanIsCoherent(plan);
  });

  it("gives every workout a 12:00-local start and an unknown duration (§10.2)", () => {
    for (const workout of plan.workouts) {
      expect(workout.duration_seconds).toBeNull();
      const local = new Date(workout.started_at);
      expect(local.getHours()).toBe(12);
      expect(local.getMinutes()).toBe(0);
    }
  });

  it("marks every set complete and of type Working Set (§10.2)", () => {
    const workingSetType = plan.setTypes.find((type) => type.name === "Working Set");
    expect(workingSetType).toBeDefined();
    expect(plan.sets.every((set) => set.completed)).toBe(true);
    expect(plan.sets.every((set) => set.set_type_id === workingSetType?.id)).toBe(true);
  });

  it("strips the trailing date from the workout title to get the focus", () => {
    for (const workout of plan.workouts) {
      expect(workout.focus_label).not.toMatch(/\d{1,2}\/\d{1,2}$/);
      expect(workout.focus_label.length).toBeGreaterThan(0);
    }
  });

  it("flags created exercises as needing review (§10.2)", () => {
    expect(plan.report.needsReview.length).toBeGreaterThan(0);
  });

  it("warns that the v1 CSV defaults several fields (§10.2)", () => {
    expect(plan.report.warnings.join(" ")).toContain("no set type, completed flag");
  });

  it("preserves the ordering of several weigh-ins on the same day (§10.2)", () => {
    const byDay = new Map<string, string[]>();
    for (const entry of plan.bodyWeights) {
      const day = entry.measured_at.slice(0, 10);
      byDay.set(day, [...(byDay.get(day) ?? []), entry.measured_at]);
    }

    for (const times of byDay.values()) {
      const sorted = [...times].sort();
      expect(times).toEqual(sorted);
    }
  });

  it("re-importing in merge mode adds nothing", () => {
    const existing: ExistingRows = {
      gyms: plan.gyms,
      muscleGroups: plan.muscleGroups,
      equipment: plan.equipment,
      setTypes: plan.setTypes,
      plates: plan.plates,
      exercises: plan.exercises,
      workouts: plan.workouts,
      bodyWeights: plan.bodyWeights,
    };

    const second = importV1Csv(sections, existing, "merge");

    expect(second.workouts).toHaveLength(0);
    expect(second.bodyWeights).toHaveLength(0);
    expect(second.sets).toHaveLength(0);
  });
});

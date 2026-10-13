import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectFormat } from "./detect";
import type { ExistingRows } from "./types";
import { importV1Json } from "./v1-json";
import { expectPlanIsCoherent } from "./test-assertions";

/**
 * Phase 7's acceptance criterion: **the real sample file imports cleanly**.
 *
 * This is the user's actual v1 export, not a synthesized fixture, which makes it
 * the strongest available check on the mapper.
 */
const SAMPLE = join(process.cwd(), "docs/samples", "peakhealth_backup_2026-10-12.json");
const text = readFileSync(SAMPLE, "utf8");
const parsed = JSON.parse(text) as Record<string, unknown>;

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

const plan = importV1Json(parsed, emptyExisting());

describe("real sample file: v1 JSON", () => {
  it("is detected as a v1 JSON export", () => {
    expect(detectFormat(text)).toBe("v1-json");
  });

  it("imports without throwing and produces rows", () => {
    expect(plan.format).toBe("v1-json");
    expect(plan.exercises.length).toBeGreaterThan(0);
    expect(plan.workouts.length).toBeGreaterThan(0);
    expect(plan.sets.length).toBeGreaterThan(0);
    expect(plan.bodyWeights.length).toBeGreaterThan(0);
  });

  it("maps every history entry to a completed workout", () => {
    const history = parsed.history as unknown[];
    expect(plan.report.counts.workouts).toBe(history.length);
    expect(plan.workouts.every((workout) => workout.status === "completed")).toBe(true);
  });

  it("produces a coherent, fully linked plan", () => {
    expectPlanIsCoherent(plan);
  });

  it("gives every exercise a real UUID, not a legacy short id (AD-9)", () => {
    for (const exercise of plan.exercises) {
      expect(exercise.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    }
  });

  it("keeps legacy workout ids so a re-import is idempotent", () => {
    const historyIds = (parsed.history as Array<{ id: string }>).map((entry) => entry.id);
    const imported = new Set(plan.workouts.map((workout) => workout.id));
    for (const id of historyIds) expect(imported.has(id)).toBe(true);
  });

  it("applies the legacy settings to the profile", () => {
    expect(plan.profile?.weight_unit).toBe("lbs");
    expect(["light", "dark"]).toContain(plan.profile?.theme_mode);
    expect(plan.profile?.accent).toBeDefined();
  });

  it("reports fontSize as dropped (§10.1)", () => {
    expect(plan.report.dropped.join(" ")).toContain("fontSize");
  });

  it("skips nothing", () => {
    expect(plan.report.skipped).toEqual([]);
  });

  it("creates no rep types, because every legacy name maps (§10.1)", () => {
    expect(plan.report.needsReview.filter((note) => note.includes("rep types"))).toEqual([]);
  });

  it("re-importing over its own output creates nothing new (idempotent)", () => {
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
    const second = importV1Json(parsed, existing);

    expect(second.gyms).toHaveLength(0);
    expect(second.muscleGroups).toHaveLength(0);
    expect(second.equipment).toHaveLength(0);
    expect(second.exercises).toHaveLength(0);
    expect(second.setTypes).toHaveLength(0);
  });
});

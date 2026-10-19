import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { newRow } from "@/lib/row";
import { hydrateWorkoutSummaries, listHistoryEntries, listHistoryFilterables } from "./repo";

/**
 * Integration tests for the history list (§7.7).
 *
 * `limit` exists because the dashboard shows three cards and should not build 179
 * summaries it will never render. These pin that the narrowed result is exactly a
 * prefix of the full one — same workouts, same order, same summaries — so the
 * optimisation can never change what is displayed.
 */

/** One completed workout with one exercise and two sets. */
async function addWorkout(startedAt: string, weight: number) {
  const exercise = { ...newRow(), name: `Exercise ${startedAt}`, type: "weight" as const,
    equipment_id: null, muscle_group_ids: [], notes: "", plate_calc_enabled: false,
    bar_weight: 45, plate_mode: "per_side" as const };
  await db.exercises.put(exercise);

  const workout = {
    ...newRow(),
    title: "Session",
    status: "completed" as const,
    started_at: startedAt,
    ended_at: null,
    paused_at: null,
    paused_total_seconds: 0,
    duration_seconds: 3600,
    gym_id: null,
    gym_other: null,
    split_day_id: null,
    focus_label: "Custom",
    notes: "",
  };
  await db.workouts.put(workout);

  const link = {
    ...newRow(),
    workout_id: workout.id,
    exercise_id: exercise.id,
    position: 0,
    superset_id: null,
    notes: "",
  };
  await db.workout_exercises.put(link);

  const setType = (await db.set_types.toArray()).find((type) => type.counts_for_prs);
  expect(setType).toBeDefined();

  for (const position of [1, 2]) {
    await db.sets.put({
      ...newRow(),
      workout_exercise_id: link.id,
      position,
      set_type_id: setType?.id ?? "",
      weight,
      reps: 5,
      duration_seconds: null,
      distance: null,
      speed: null,
      completed: true,
      completed_at: null,
      plate_config: null,
    });
  }

  return workout;
}

describe("listHistoryEntries (§7.7)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("returns completed workouts newest first", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);
    await addWorkout("2026-03-01T12:00:00.000Z", 300);
    await addWorkout("2026-02-01T12:00:00.000Z", 200);

    const entries = await listHistoryEntries();

    expect(entries.map((entry) => entry.workout.started_at)).toEqual([
      "2026-03-01T12:00:00.000Z",
      "2026-02-01T12:00:00.000Z",
      "2026-01-01T12:00:00.000Z",
    ]);
  });

  it("summarises each workout's sets", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);

    const [entry] = await listHistoryEntries();

    // Two sets of 100 x 5.
    expect(entry.summary.volume).toBe(1000);
    expect(entry.summary.completedSets).toBe(2);
    expect(entry.summary.exerciseCount).toBe(1);
  });

  it("limit returns an exact prefix of the full list, summaries included", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);
    await addWorkout("2026-02-01T12:00:00.000Z", 200);
    await addWorkout("2026-03-01T12:00:00.000Z", 300);
    await addWorkout("2026-04-01T12:00:00.000Z", 400);

    const all = await listHistoryEntries();
    const three = await listHistoryEntries({ limit: 3 });

    expect(all).toHaveLength(4);
    expect(three).toHaveLength(3);
    expect(three).toEqual(all.slice(0, 3));
  });

  it("limit larger than the data returns everything", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);

    expect(await listHistoryEntries({ limit: 10 })).toEqual(await listHistoryEntries());
  });

  it("limit 0 returns nothing", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);

    expect(await listHistoryEntries({ limit: 0 })).toEqual([]);
  });

  it("excludes workouts that are not completed", async () => {
    const workout = await addWorkout("2026-01-01T12:00:00.000Z", 100);
    await db.workouts.update(workout.id, { status: "active" });

    expect(await listHistoryEntries()).toEqual([]);
  });

  it("filterables hydrated in full match listHistoryEntries exactly", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);
    await addWorkout("2026-02-01T12:00:00.000Z", 200);
    await addWorkout("2026-03-01T12:00:00.000Z", 300);

    const full = await listHistoryEntries();
    const filterables = await listHistoryFilterables();
    const hydrated = await hydrateWorkoutSummaries(filterables.map((entry) => entry.workout));

    // The paginated page renders `hydrated`, so it must be byte-for-byte the
    // same as the monolithic read — same order, same summaries, same filterable.
    expect(hydrated).toEqual(full);
  });

  it("hydrating an empty window returns nothing", async () => {
    await addWorkout("2026-01-01T12:00:00.000Z", 100);

    expect(await hydrateWorkoutSummaries([])).toEqual([]);
  });
});

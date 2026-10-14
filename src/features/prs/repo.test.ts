import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/dates";
import { ensureSeeded } from "@/lib/seed";
import { OVERALL_SCOPE } from "./logic/buildBoard";
import { rebuildBoardsForExercise, rebuildBoardsForExercises } from "./repo";
import { addExercise, addGym, addSet, addWorkout, board } from "./test-helpers";

/**
 * Integration tests for the PR rebuild path (PR-11, PR-12).
 *
 * The engine itself is exhaustively unit-tested under `logic/`; these cover the
 * glue that reads Dexie, filters qualifying sets, and replaces `pr_records`.
 * They run against `fake-indexeddb`, so the real transaction behaviour is
 * exercised rather than mocked.
 */

let workingTypeId = "";
let warmupTypeId = "";

describe("rebuildBoardsForExercise (PR-11, PR-12)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();

    const types = await db.set_types.toArray();
    workingTypeId = types.find((type) => type.counts_for_prs)?.id ?? "";
    warmupTypeId = types.find((type) => !type.counts_for_prs)?.id ?? "";
    expect(workingTypeId).not.toBe("");
    expect(warmupTypeId).not.toBe("");
  });

  it("creates a record from the first qualifying set, on Overall and the gym", async () => {
    const gym = await addGym("Home Gym");
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: gym.id });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
    });

    const records = await rebuildBoardsForExercise(exercise.id);

    expect(new Set(records.map((record) => record.scope))).toEqual(
      new Set([OVERALL_SCOPE, gym.id]),
    );

    const overall = await board(exercise.id, OVERALL_SCOPE);
    expect(overall).toHaveLength(1);
    expect(overall[0]).toMatchObject({ weight: 100, reps: 5, is_weight_pr: true });
  });

  it("writes the records to Dexie, not just returns them", async () => {
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 135,
      reps: 5,
      setTypeId: workingTypeId,
    });

    await rebuildBoardsForExercise(exercise.id);

    expect(await db.pr_records.count()).toBeGreaterThan(0);
    expect(await board(exercise.id, OVERALL_SCOPE)).toHaveLength(1);
  });

  it("replaces records rather than duplicating them (PR-12)", async () => {
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
    });

    await rebuildBoardsForExercise(exercise.id);
    const afterFirst = await db.pr_records.count();
    await rebuildBoardsForExercise(exercise.id);

    expect(await db.pr_records.count()).toBe(afterFirst);
    expect(afterFirst).toBe(1);
  });

  it("ignores warm-up sets (AD-11)", async () => {
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 45,
      reps: 10,
      setTypeId: warmupTypeId,
    });

    expect(await rebuildBoardsForExercise(exercise.id)).toEqual([]);
    expect(await db.pr_records.count()).toBe(0);
  });

  it("ignores incomplete sets", async () => {
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
      completed: false,
    });

    expect(await rebuildBoardsForExercise(exercise.id)).toEqual([]);
  });

  it("orders by workout start, so a backdated session is the origin (PR-9)", async () => {
    const exercise = await addExercise();
    const later = await addWorkout({ startedAt: "2026-03-08T12:00:00.000Z", gymId: null });
    const earlier = await addWorkout({ startedAt: "2026-03-01T12:00:00.000Z", gymId: null });

    await addSet({
      workoutId: later.id,
      exerciseId: exercise.id,
      weight: 105,
      reps: 5,
      setTypeId: workingTypeId,
    });
    await addSet({
      workoutId: earlier.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
    });

    await rebuildBoardsForExercise(exercise.id);

    // 105x5 dominates 100x5, so only it stays active...
    const overall = await board(exercise.id, OVERALL_SCOPE);
    expect(overall).toHaveLength(1);
    expect(overall[0].weight).toBe(105);

    // ...but the earlier set was still processed first and is kept as history.
    const retired = (await db.pr_records.toArray()).find(
      (record) => record.retired_at !== null,
    );
    expect(retired?.weight).toBe(100);
    expect(retired?.achieved_at).toBe("2026-03-01T12:00:00.000Z");
  });

  it("keeps gym scopes isolated end to end (required test 8)", async () => {
    const gymA = await addGym("Gym A");
    const gymB = await addGym("Gym B");
    const exercise = await addExercise();

    const atA = await addWorkout({ startedAt: "2026-03-01T12:00:00.000Z", gymId: gymA.id });
    const atB = await addWorkout({ startedAt: "2026-03-08T12:00:00.000Z", gymId: gymB.id });

    await addSet({ workoutId: atA.id, exerciseId: exercise.id, weight: 100, reps: 5, setTypeId: workingTypeId });
    await addSet({ workoutId: atB.id, exerciseId: exercise.id, weight: 200, reps: 5, setTypeId: workingTypeId });

    await rebuildBoardsForExercise(exercise.id);

    // Overall sees both gyms, so 200x5 retires 100x5.
    expect((await board(exercise.id, OVERALL_SCOPE)).map((r) => r.weight)).toEqual([200]);
    // Each gym board only sees its own session, so both stay active.
    expect((await board(exercise.id, gymA.id)).map((r) => r.weight)).toEqual([100]);
    expect((await board(exercise.id, gymB.id)).map((r) => r.weight)).toEqual([200]);
  });

  it("counts an 'Other' free-text gym toward Overall only (AD-11)", async () => {
    const exercise = await addExercise();
    const workout = await addWorkout({
      startedAt: nowIso(),
      gymId: null,
      gymOther: "Hotel gym",
    });
    await addSet({ workoutId: workout.id, exerciseId: exercise.id, weight: 100, reps: 5, setTypeId: workingTypeId });

    const records = await rebuildBoardsForExercise(exercise.id);

    expect([...new Set(records.map((record) => record.scope))]).toEqual([OVERALL_SCOPE]);
  });

  it("re-activates the previous record when a PR set is un-completed (required test 6)", async () => {
    const exercise = await addExercise();
    const first = await addWorkout({ startedAt: "2026-03-01T12:00:00.000Z", gymId: null });
    const second = await addWorkout({ startedAt: "2026-03-08T12:00:00.000Z", gymId: null });

    await addSet({ workoutId: first.id, exerciseId: exercise.id, weight: 100, reps: 5, setTypeId: workingTypeId });
    const { set: prSet } = await addSet({
      workoutId: second.id,
      exerciseId: exercise.id,
      weight: 105,
      reps: 5,
      setTypeId: workingTypeId,
    });

    await rebuildBoardsForExercise(exercise.id);
    expect((await board(exercise.id, OVERALL_SCOPE)).map((r) => r.weight)).toEqual([105]);

    // Un-completing removes the set from the qualifying list.
    await db.sets.put({ ...prSet, completed: false });
    await rebuildBoardsForExercise(exercise.id);

    const overall = await board(exercise.id, OVERALL_SCOPE);
    expect(overall).toHaveLength(1);
    expect(overall[0].weight).toBe(100);
    expect(overall[0].retired_at).toBeNull();
  });

  it("drops the record when its only set is soft-deleted", async () => {
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    const { set } = await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
    });

    await rebuildBoardsForExercise(exercise.id);
    expect(await db.pr_records.count()).toBe(1);

    await db.sets.put({ ...set, deleted_at: nowIso(), deleted: 1 });
    await rebuildBoardsForExercise(exercise.id);

    expect(await db.pr_records.count()).toBe(0);
  });

  it("includes completed sets from a workout that is still in progress (PR-14)", async () => {
    // This is what makes the live alert fire: marking a set complete mid-workout
    // rebuilds the board, and the workout is not yet `completed`.
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    await db.workouts.put({ ...workout, status: "active", duration_seconds: null });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
    });

    const records = await rebuildBoardsForExercise(exercise.id);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ weight: 100, reps: 5 });
  });

  it("excludes sets from a discarded workout", async () => {
    // Discarding soft-deletes the workout, so its PRs must disappear.
    const exercise = await addExercise();
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });
    await addSet({
      workoutId: workout.id,
      exerciseId: exercise.id,
      weight: 100,
      reps: 5,
      setTypeId: workingTypeId,
    });

    await rebuildBoardsForExercise(exercise.id);
    expect(await db.pr_records.count()).toBe(1);

    await db.workouts.put({ ...workout, deleted_at: nowIso(), deleted: 1 });
    await rebuildBoardsForExercise(exercise.id);

    expect(await db.pr_records.count()).toBe(0);
  });

  it("returns an empty list for an unknown exercise", async () => {
    expect(await rebuildBoardsForExercise("missing")).toEqual([]);
  });

  it("rebuilds several exercises at once", async () => {
    const first = await addExercise("Bench Press");
    const second = await addExercise("Squat");
    const workout = await addWorkout({ startedAt: nowIso(), gymId: null });

    await addSet({ workoutId: workout.id, exerciseId: first.id, weight: 100, reps: 5, setTypeId: workingTypeId });
    await addSet({ workoutId: workout.id, exerciseId: second.id, weight: 200, reps: 5, setTypeId: workingTypeId });

    await rebuildBoardsForExercises([first.id, second.id]);

    expect(await board(first.id, OVERALL_SCOPE)).toHaveLength(1);
    expect(await board(second.id, OVERALL_SCOPE)).toHaveLength(1);
  });

  it("tracks the first and latest occurrence dates (PR-15, PR-7)", async () => {
    const exercise = await addExercise();
    const first = await addWorkout({ startedAt: "2026-03-01T12:00:00.000Z", gymId: null });
    const second = await addWorkout({ startedAt: "2026-03-08T12:00:00.000Z", gymId: null });

    await addSet({ workoutId: first.id, exerciseId: exercise.id, weight: 100, reps: 5, setTypeId: workingTypeId });
    await addSet({ workoutId: second.id, exerciseId: exercise.id, weight: 100, reps: 5, setTypeId: workingTypeId });

    await rebuildBoardsForExercise(exercise.id);

    // Repeating the same weight x reps is a match, not a new record.
    const overall = await board(exercise.id, OVERALL_SCOPE);
    expect(overall).toHaveLength(1);
    expect(overall[0].achieved_at).toBe("2026-03-01T12:00:00.000Z");
    expect(overall[0].last_matched_at).toBe("2026-03-08T12:00:00.000Z");
  });

  it("keeps a lighter, higher-rep record active (Pareto frontier)", async () => {
    const exercise = await addExercise();
    const first = await addWorkout({ startedAt: "2026-03-01T12:00:00.000Z", gymId: null });
    const second = await addWorkout({ startedAt: "2026-03-08T12:00:00.000Z", gymId: null });

    await addSet({ workoutId: first.id, exerciseId: exercise.id, weight: 100, reps: 8, setTypeId: workingTypeId });
    await addSet({ workoutId: second.id, exerciseId: exercise.id, weight: 110, reps: 3, setTypeId: workingTypeId });

    await rebuildBoardsForExercise(exercise.id);

    // 110x3 does not dominate 100x8, so both remain on the board.
    expect((await board(exercise.id, OVERALL_SCOPE)).map((r) => r.weight)).toEqual([110, 100]);
  });
});

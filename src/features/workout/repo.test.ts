import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { getActiveWorkout, startWorkout } from "./repo";

/**
 * The workout lifecycle writes through `putRow`, so these tests cover the exact
 * path the user hit when "Begin workout" failed with
 * `NotFoundError: The specified object store was not found`.
 */
describe("workout lifecycle", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("startWorkout creates an active workout", async () => {
    const workout = await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });

    expect(workout.status).toBe("active");
    expect(workout.duration_seconds).toBeNull();
    expect(workout.paused_total_seconds).toBe(0);
    // §8.1: the title matches the legacy `"{focus} - M/D"` format.
    expect(workout.title).toMatch(/^Push - \d{1,2}\/\d{1,2}$/);

    expect(await db.workouts.get(workout.id)).toBeDefined();
  });

  it("remembers the chosen gym as last_gym_id", async () => {
    const gym = await db.gyms.toCollection().first();
    expect(gym).toBeDefined();

    await startWorkout({
      focusLabel: "Push",
      gymId: gym?.id ?? null,
      gymOther: null,
      splitDayId: null,
    });

    const profile = await db.profiles.toCollection().first();
    expect(profile?.last_gym_id).toBe(gym?.id);
  });

  it("exposes the workout through getActiveWorkout", async () => {
    await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });

    const active = await getActiveWorkout();
    expect(active?.focus_label).toBe("Push");
  });

  it("refuses to start a second workout while one is active (§8.3)", async () => {
    await startWorkout({
      focusLabel: "Push",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });

    await expect(
      startWorkout({
        focusLabel: "Pull",
        gymId: null,
        gymOther: null,
        splitDayId: null,
      }),
    ).rejects.toThrow(/already in progress/i);

    expect(await db.workouts.count()).toBe(1);
  });

  it("stores an 'Other' free-text gym without a gym id", async () => {
    const workout = await startWorkout({
      focusLabel: "Travel",
      gymId: null,
      gymOther: "Hotel gym",
      splitDayId: null,
    });

    expect(workout.gym_id).toBeNull();
    expect(workout.gym_other).toBe("Hotel gym");
  });

  it("falls back to the Custom focus when the label is blank", async () => {
    const workout = await startWorkout({
      focusLabel: "   ",
      gymId: null,
      gymOther: null,
      splitDayId: null,
    });
    expect(workout.focus_label).toBe("Custom");
  });
});

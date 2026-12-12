import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  SEED_EQUIPMENT,
  SEED_GYM_NAME,
  SEED_MUSCLE_GROUPS,
  SEED_PLATES_LBS,
  SEED_SET_TYPES,
  ensureSeeded,
  isSeeded,
  resetLocalData,
} from "./seed";

/** Every query in the app filters soft-deleted rows, so the tests do too. */
const live = <T extends { deleted_at: string | null }>(rows: T[]) =>
  rows.filter((row) => row.deleted_at === null);

describe("seed (§5 first-run data)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("seeds the library on first run", async () => {
    const seeded = await ensureSeeded();

    expect(seeded).toBe(true);
    expect(await isSeeded()).toBe(true);
    expect(live(await db.set_types.toArray())).toHaveLength(4);
    expect(live(await db.muscle_groups.toArray())).toHaveLength(11);
    expect(live(await db.equipment.toArray())).toHaveLength(8);
    expect(live(await db.plates.toArray())).toHaveLength(6);
    expect(live(await db.gyms.toArray())).toHaveLength(1);
  });

  it("creates exactly one profile with the documented defaults", async () => {
    await ensureSeeded();

    const profiles = live(await db.profiles.toArray());
    expect(profiles).toHaveLength(1);
    expect(profiles[0].weight_unit).toBe("lbs");
    expect(profiles[0].accent).toBe("orange");
    expect(profiles[0].nav_orientation).toBe("bottom");
    expect(profiles[0].user_id).toBe("local");
  });

  it("marks only Working Set and Drop Set as counting for PRs (AD-11)", async () => {
    await ensureSeeded();

    const types = live(await db.set_types.toArray());
    const byName = Object.fromEntries(types.map((type) => [type.name, type]));

    expect(byName["Warm-up"].counts_for_prs).toBe(false);
    expect(byName["Working Set"].counts_for_prs).toBe(true);
    expect(byName["Drop Set"].counts_for_prs).toBe(true);
    expect(byName["Cool-down"].counts_for_prs).toBe(false);
  });

  it("orders set types by sort_order with Working Set first among PR types", async () => {
    await ensureSeeded();

    const types = live(await db.set_types.toArray()).sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    expect(types.map((type) => type.name)).toEqual(SEED_SET_TYPES.map((type) => type.name));
  });

  it("seeds equipment as available at all gyms (empty gym_ids)", async () => {
    await ensureSeeded();

    for (const item of live(await db.equipment.toArray())) {
      expect(item.gym_ids).toEqual([]);
    }
    expect(
      live(await db.equipment.toArray())
        .map((item) => item.name)
        .sort(),
    ).toEqual([...SEED_EQUIPMENT].sort());
  });

  it("seeds lbs plates, heaviest first, in the documented set", async () => {
    await ensureSeeded();

    const plates = live(await db.plates.toArray());
    expect(plates.every((plate) => plate.unit === "lbs")).toBe(true);
    expect(plates.map((plate) => plate.weight).sort((a, b) => b - a)).toEqual([
      ...SEED_PLATES_LBS,
    ]);
  });

  it("seeds the Home Gym and the documented muscle groups", async () => {
    await ensureSeeded();

    expect(live(await db.gyms.toArray())[0].name).toBe(SEED_GYM_NAME);
    expect(
      live(await db.muscle_groups.toArray())
        .map((group) => group.name)
        .sort(),
    ).toEqual([...SEED_MUSCLE_GROUPS].sort());
  });

  it("is idempotent: a second call does not duplicate anything", async () => {
    await ensureSeeded();
    const secondRun = await ensureSeeded();

    expect(secondRun).toBe(false);
    expect(live(await db.set_types.toArray())).toHaveLength(4);
    expect(live(await db.muscle_groups.toArray())).toHaveLength(11);
    expect(live(await db.profiles.toArray())).toHaveLength(1);
  });

  it("seeds nothing beyond the documented tables", async () => {
    await ensureSeeded();

    expect(await db.exercises.count()).toBe(0);
    expect(await db.splits.count()).toBe(0);
    expect(await db.workouts.count()).toBe(0);
    expect(await db.body_weights.count()).toBe(0);
    expect(await db.pr_records.count()).toBe(0);
  });

  it("resetLocalData wipes user data and re-seeds the library", async () => {
    await ensureSeeded();
    await db.exercises.add({
      ...(await db.set_types.toArray())[0],
      id: "exercise-1",
      name: "Bench Press",
      type: "weight",
      equipment_id: null,
      muscle_group_ids: [],
      notes: "",
      plate_calc_enabled: false,
      bar_weight: 0,
      plate_mode: "per_side",
    });
    expect(await db.exercises.count()).toBe(1);

    await resetLocalData();

    expect(await db.exercises.count()).toBe(0);
    expect(live(await db.set_types.toArray())).toHaveLength(4);
    expect(live(await db.profiles.toArray())).toHaveLength(1);
  });
});

/**
 * Loads the plain-data snapshot every analytics dashboard runs on (AD-4).
 *
 * The snapshot is deliberately raw: all filtering and arithmetic happens in the
 * pure functions, so a dashboard can be reasoned about (and tested) without a
 * database.
 */
import type { PrRecord } from "@/lib/db-types";
import { db } from "@/lib/db";
import { sortByName } from "@/lib/sort";
import type { AnalyticsSnapshot } from "./logic/flatten";
import type { FilterOptions } from "./components/SectionFilterBar";

export async function loadAnalyticsSnapshot(): Promise<AnalyticsSnapshot> {
  const [workouts, workoutExercises, sets, exercises] = await Promise.all([
    db.workouts.filter((row) => row.deleted_at === null).toArray(),
    db.workout_exercises.filter((row) => row.deleted_at === null).toArray(),
    db.sets.filter((row) => row.deleted_at === null).toArray(),
    // Archived exercises are included on purpose: history must keep rendering.
    db.exercises.toArray(),
  ]);

  return { workouts, workoutExercises, sets, exercises };
}

/** Workout ids that recorded a duration, for A4/A5's duration metrics. */
export async function loadDurationMap(): Promise<Map<string, number | null>> {
  const workouts = await db.workouts
    .filter((row) => row.deleted_at === null && row.status === "completed")
    .toArray();
  return new Map(workouts.map((workout) => [workout.id, workout.duration_seconds]));
}

/** The name lookups the dashboards and tables need for labels. */
export async function loadNameMaps(): Promise<{
  gyms: Record<string, string>;
  muscles: Record<string, string>;
  equipment: Record<string, string>;
  exercises: Record<string, string>;
  focus: Map<string, string>;
}> {
  const [gyms, muscles, equipment, exercises, workouts] = await Promise.all([
    db.gyms.filter((row) => row.deleted_at === null).toArray(),
    db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    db.equipment.filter((row) => row.deleted_at === null).toArray(),
    db.exercises.toArray(),
    db.workouts.filter((row) => row.deleted_at === null).toArray(),
  ]);

  return {
    gyms: Object.fromEntries(gyms.map((gym) => [gym.id, gym.name])),
    muscles: Object.fromEntries(muscles.map((group) => [group.id, group.name])),
    equipment: Object.fromEntries(equipment.map((item) => [item.id, item.name])),
    exercises: Object.fromEntries(exercises.map((item) => [item.id, item.name])),
    focus: new Map(workouts.map((workout) => [workout.id, workout.focus_label])),
  };
}

/** The option lists every section's filter bar draws from. */
export async function loadFilterOptions(): Promise<FilterOptions> {
  const [gyms, splitDays, exercises, muscleGroups, equipment, setTypes] = await Promise.all([
    db.gyms.filter((row) => row.deleted_at === null).toArray(),
    db.split_days.filter((row) => row.deleted_at === null).toArray(),
    db.exercises.filter((row) => row.deleted_at === null).toArray(),
    db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    db.equipment.filter((row) => row.deleted_at === null).toArray(),
    db.set_types.filter((row) => row.deleted_at === null).toArray(),
  ]);

  const toOptions = <T extends { id: string; name: string }>(rows: T[]) =>
    sortByName(rows, (row) => row.name).map((row) => ({ id: row.id, label: row.name }));

  return {
    gyms: toOptions(gyms),
    splitDays: toOptions(splitDays),
    exercises: toOptions(exercises),
    muscleGroups: toOptions(muscleGroups),
    equipment: toOptions(equipment),
    // Set types follow their configured order rather than A-Z (§7.9).
    setTypes: [...setTypes]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((type) => ({ id: type.id, label: type.name })),
  };
}

/** Every PR record, for A2. `pr_records` is local-only derived data (AD-3). */
export async function loadPrRecords(): Promise<PrRecord[]> {
  return db.pr_records.toArray();
}

/** Body weight entries, for A8. */
export async function loadBodyWeightEntries(): Promise<
  Array<{ measuredAt: string; weight: number }>
> {
  const rows = await db.body_weights.filter((row) => row.deleted_at === null).toArray();
  return rows.map((row) => ({ measuredAt: row.measured_at, weight: row.weight }));
}

/** Everything the analytics page needs, loaded in one pass. */
export interface AnalyticsData {
  snapshot: AnalyticsSnapshot;
  options: FilterOptions;
  names: {
    gyms: Record<string, string>;
    muscles: Record<string, string>;
    equipment: Record<string, string>;
    exercises: Record<string, string>;
    focus: Map<string, string>;
  };
  prRecords: PrRecord[];
  bodyWeights: Array<{ measuredAt: string; weight: number }>;
}

/**
 * One read of each table for the whole page.
 *
 * The page used to make five separate `useLiveQuery` calls, which read
 * `exercises` three times, `workouts` twice and `gyms`/`muscle_groups`/`equipment`
 * twice each — and, because each is its own promise, gated the first paint on the
 * slowest of five rather than on one. Reading each table once and assembling the
 * same shapes here removes both costs.
 */
export async function loadAnalyticsData(): Promise<AnalyticsData> {
  const [
    workouts,
    workoutExercises,
    sets,
    exercises,
    gyms,
    muscleGroups,
    equipment,
    splitDays,
    setTypes,
    prRecords,
    bodyWeightRows,
  ] = await Promise.all([
    db.workouts.filter((row) => row.deleted_at === null).toArray(),
    db.workout_exercises.filter((row) => row.deleted_at === null).toArray(),
    db.sets.filter((row) => row.deleted_at === null).toArray(),
    // Archived exercises are included on purpose: history must keep rendering.
    db.exercises.toArray(),
    db.gyms.filter((row) => row.deleted_at === null).toArray(),
    db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    db.equipment.filter((row) => row.deleted_at === null).toArray(),
    db.split_days.filter((row) => row.deleted_at === null).toArray(),
    db.set_types.filter((row) => row.deleted_at === null).toArray(),
    db.pr_records.toArray(),
    db.body_weights.filter((row) => row.deleted_at === null).toArray(),
  ]);

  const toOptions = <T extends { id: string; name: string }>(rows: T[]) =>
    sortByName(rows, (row) => row.name).map((row) => ({ id: row.id, label: row.name }));

  return {
    snapshot: { workouts, workoutExercises, sets, exercises },
    options: {
      gyms: toOptions(gyms),
      splitDays: toOptions(splitDays),
      // Only live exercises are offered as filters, even though the snapshot
      // keeps archived ones so old workouts still render their names.
      exercises: toOptions(exercises.filter((row) => row.deleted_at === null)),
      muscleGroups: toOptions(muscleGroups),
      equipment: toOptions(equipment),
      // Set types follow their configured order rather than A-Z (§7.9).
      setTypes: [...setTypes]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((type) => ({ id: type.id, label: type.name })),
    },
    names: {
      gyms: Object.fromEntries(gyms.map((gym) => [gym.id, gym.name])),
      muscles: Object.fromEntries(muscleGroups.map((group) => [group.id, group.name])),
      equipment: Object.fromEntries(equipment.map((item) => [item.id, item.name])),
      exercises: Object.fromEntries(exercises.map((item) => [item.id, item.name])),
      focus: new Map(workouts.map((workout) => [workout.id, workout.focus_label])),
    },
    prRecords,
    bodyWeights: bodyWeightRows.map((row) => ({
      measuredAt: row.measured_at,
      weight: row.weight,
    })),
  };
}

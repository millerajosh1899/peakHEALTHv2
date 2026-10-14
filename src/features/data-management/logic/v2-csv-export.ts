/**
 * v2 CSV export (§10.3). **Pure**.
 *
 * Writes every table as its own section so the file round-trips, while keeping
 * human-readable names beside the ids so it is usable in a spreadsheet.
 */
import Papa from "papaparse";
import type {
  BodyWeight,
  Equipment,
  Exercise,
  Gym,
  MuscleGroup,
  Plate,
  SetType,
  Split,
  SplitDay,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import type { Snapshot } from "./v2-json-export";
import {
  LIST_SEPARATOR,
  SECTION_COLUMNS,
  SECTION_MARKERS,
  V2_CSV_FIRST_LINE,
} from "./v2-csv-sections";

type Row = Record<string, string>;

const str = (value: string | null | undefined) => value ?? "";
const num = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);
const bool = (value: boolean) => (value ? "true" : "false");
const list = (values: string[]) => values.join(LIST_SEPARATOR);

/** The four columns every section repeats, so timestamps survive a round-trip. */
function base(row: {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}): Row {
  return {
    ID: row.id,
    "User ID": row.user_id,
    "Created At": row.created_at,
    "Updated At": row.updated_at,
  };
}

function live<T extends { deleted_at: string | null }>(rows: T[]): T[] {
  return rows.filter((row) => row.deleted_at === null);
}

/** `Key,Value` pairs — one row per profile field, so adding a field is additive. */
function profileRows(snapshot: Snapshot): Row[] {
  const profile = snapshot.profile;
  if (!profile || profile.deleted_at !== null) return [];

  const entries: Array<[string, string]> = [
    ["id", profile.id],
    ["user_id", profile.user_id],
    ["created_at", profile.created_at],
    ["updated_at", profile.updated_at],
    ["username", profile.username],
    ["avatar_url", str(profile.avatar_url)],
    ["dob", str(profile.dob)],
    ["gender", profile.gender],
    ["weight_unit", profile.weight_unit],
    ["theme_mode", profile.theme_mode],
    ["accent", profile.accent],
    ["nav_orientation", profile.nav_orientation],
    ["last_gym_id", str(profile.last_gym_id)],
  ];

  return entries.map(([Key, Value]) => ({ Key, Value }));
}

interface LogLookups {
  gymName: Map<string, string>;
  setTypeName: Map<string, string>;
  splitDayName: Map<string, string>;
  exerciseName: Map<string, string>;
  exerciseType: Map<string, string>;
}

/**
 * Flatten the workout log to one row per set.
 *
 * A workout with no exercises, and an exercise with no sets, each still emit one
 * row with the child columns blank — otherwise an empty workout would be silently
 * dropped on export.
 */
function workoutLogRows(
  workouts: Workout[],
  links: WorkoutExercise[],
  sets: WorkoutSet[],
  lookups: LogLookups,
): Row[] {
  const linksByWorkout = new Map<string, WorkoutExercise[]>();
  for (const link of links) {
    linksByWorkout.set(link.workout_id, [...(linksByWorkout.get(link.workout_id) ?? []), link]);
  }

  const setsByLink = new Map<string, WorkoutSet[]>();
  for (const set of sets) {
    setsByLink.set(set.workout_exercise_id, [
      ...(setsByLink.get(set.workout_exercise_id) ?? []),
      set,
    ]);
  }

  const rows: Row[] = [];

  for (const workout of workouts) {
    const workoutCells: Row = {
      "Workout ID": workout.id,
      "Workout User ID": workout.user_id,
      "Workout Created At": workout.created_at,
      "Workout Updated At": workout.updated_at,
      Date: workout.started_at.slice(0, 10),
      "Started At": workout.started_at,
      "Ended At": str(workout.ended_at),
      "Duration Seconds": num(workout.duration_seconds),
      "Paused Total Seconds": num(workout.paused_total_seconds),
      "Workout Title": workout.title,
      Status: workout.status,
      Focus: workout.focus_label,
      Gym: workout.gym_id ? (lookups.gymName.get(workout.gym_id) ?? "") : str(workout.gym_other),
      "Gym ID": str(workout.gym_id),
      // A free-text gym name has no row to point at, so it needs its own column or
      // it would be lost on import.
      "Gym Other": str(workout.gym_other),
      "Split Day": workout.split_day_id
        ? (lookups.splitDayName.get(workout.split_day_id) ?? "")
        : "",
      "Split Day ID": str(workout.split_day_id),
      "Workout Notes": workout.notes,
    };

    const workoutLinks = (linksByWorkout.get(workout.id) ?? []).sort(
      (a, b) => a.position - b.position,
    );

    if (workoutLinks.length === 0) {
      rows.push(workoutCells);
      continue;
    }

    for (const link of workoutLinks) {
      const linkCells: Row = {
        "Exercise ID": link.exercise_id,
        Exercise: lookups.exerciseName.get(link.exercise_id) ?? "",
        "Exercise Type": lookups.exerciseType.get(link.exercise_id) ?? "",
        "Workout Exercise ID": link.id,
        "Exercise Position": num(link.position),
        "Exercise Notes": link.notes,
      };

      const linkSets = (setsByLink.get(link.id) ?? []).sort((a, b) => a.position - b.position);

      if (linkSets.length === 0) {
        rows.push({ ...workoutCells, ...linkCells });
        continue;
      }

      for (const set of linkSets) {
        rows.push({
          ...workoutCells,
          ...linkCells,
          "Set ID": set.id,
          Set: num(set.position),
          "Set Type": lookups.setTypeName.get(set.set_type_id) ?? "",
          "Set Type ID": set.set_type_id,
          Weight: num(set.weight),
          Reps: num(set.reps),
          Time: num(set.duration_seconds),
          Distance: num(set.distance),
          Speed: num(set.speed),
          Completed: bool(set.completed),
          "Completed At": str(set.completed_at),
          "Set Notes": "",
          "Plate Config": set.plate_config ? JSON.stringify(set.plate_config) : "",
        });
      }
    }
  }

  return rows;
}

export function buildV2Csv(snapshot: Snapshot): string {
  const gyms = live(snapshot.gyms);
  const muscleGroups = live(snapshot.muscleGroups);
  const equipment = live(snapshot.equipment);
  const setTypes = live(snapshot.setTypes);
  const plates = live(snapshot.plates);
  const exercises = live(snapshot.exercises);
  const splits = live(snapshot.splits);
  const splitDays = live(snapshot.splitDays);
  const workouts = live(snapshot.workouts);
  const links = live(snapshot.workoutExercises);
  const sets = live(snapshot.sets);
  const bodyWeights = live(snapshot.bodyWeights);

  const gymName = new Map(gyms.map((row) => [row.id, row.name]));
  const muscleName = new Map(muscleGroups.map((row) => [row.id, row.name]));
  const equipmentName = new Map(equipment.map((row) => [row.id, row.name]));
  const setTypeName = new Map(setTypes.map((row) => [row.id, row.name]));
  const splitDayName = new Map(splitDays.map((row) => [row.id, row.name]));
  const exerciseName = new Map(exercises.map((row) => [row.id, row.name]));
  const exerciseType = new Map(exercises.map((row) => [row.id, row.type]));

  const sections: string[] = [V2_CSV_FIRST_LINE];

  const write = (marker: string, columns: readonly string[], rows: Row[]) => {
    sections.push(marker);
    sections.push(Papa.unparse(rows, { columns: [...columns], newline: "\n" }));
  };

  write(SECTION_MARKERS.profile, SECTION_COLUMNS.profile, profileRows(snapshot));

  write(
    SECTION_MARKERS.gyms,
    SECTION_COLUMNS.gyms,
    gyms.map((row: Gym) => ({ ...base(row), Name: row.name })),
  );

  write(
    SECTION_MARKERS.muscleGroups,
    SECTION_COLUMNS.muscleGroups,
    muscleGroups.map((row: MuscleGroup) => ({ ...base(row), Name: row.name })),
  );

  write(
    SECTION_MARKERS.equipment,
    SECTION_COLUMNS.equipment,
    equipment.map((row: Equipment) => ({
      ...base(row),
      Name: row.name,
      "Gym IDs": list(row.gym_ids),
    })),
  );

  write(
    SECTION_MARKERS.setTypes,
    SECTION_COLUMNS.setTypes,
    setTypes.map((row: SetType) => ({
      ...base(row),
      Name: row.name,
      "Counts For PRs": bool(row.counts_for_prs),
      "Sort Order": num(row.sort_order),
    })),
  );

  write(
    SECTION_MARKERS.plates,
    SECTION_COLUMNS.plates,
    plates.map((row: Plate) => ({
      ...base(row),
      Weight: num(row.weight),
      Unit: row.unit,
    })),
  );

  write(
    SECTION_MARKERS.exercises,
    SECTION_COLUMNS.exercises,
    exercises.map((row: Exercise) => ({
      ...base(row),
      Name: row.name,
      Type: row.type,
      Equipment: row.equipment_id ? (equipmentName.get(row.equipment_id) ?? "") : "",
      "Equipment ID": str(row.equipment_id),
      "Muscle Groups": row.muscle_group_ids
        .map((id) => muscleName.get(id) ?? "")
        .filter(Boolean)
        .join(LIST_SEPARATOR),
      "Muscle Group IDs": list(row.muscle_group_ids),
      Notes: row.notes,
      "Plate Calc": bool(row.plate_calc_enabled),
      "Bar Weight": num(row.bar_weight),
      "Plate Mode": row.plate_mode,
    })),
  );

  write(
    SECTION_MARKERS.splits,
    SECTION_COLUMNS.splits,
    splits.map((row: Split) => ({
      ...base(row),
      Name: row.name,
      "Is Active": bool(row.is_active),
    })),
  );

  write(
    SECTION_MARKERS.splitDays,
    SECTION_COLUMNS.splitDays,
    splitDays.map((row: SplitDay) => ({
      ...base(row),
      "Split ID": row.split_id,
      Name: row.name,
      Position: num(row.position),
      "Muscle Group IDs": list(row.muscle_group_ids),
    })),
  );

  write(
    SECTION_MARKERS.bodyWeights,
    SECTION_COLUMNS.bodyWeights,
    bodyWeights.map((row: BodyWeight) => ({
      ...base(row),
      "Measured At": row.measured_at,
      Weight: num(row.weight),
    })),
  );

  write(
    SECTION_MARKERS.workoutLog,
    SECTION_COLUMNS.workoutLog,
    workoutLogRows(workouts, links, sets, {
      gymName,
      setTypeName,
      splitDayName,
      exerciseName,
      exerciseType,
    }),
  );

  return `${sections.join("\n")}\n`;
}

/** `peakhealth_history_2026-10-13.csv` — matches the v1 naming the user has. */
export function v2CsvFilename(exportedAt: string): string {
  return `peakhealth_history_${exportedAt.slice(0, 10)}.csv`;
}

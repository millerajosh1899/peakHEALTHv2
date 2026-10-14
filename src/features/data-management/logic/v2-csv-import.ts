/**
 * v2 CSV import (§10.3). **Pure**.
 *
 * Sections are split on their marker lines and each is parsed with Papa Parse
 * (RFC 4180), so notes containing commas or real newlines survive. Rows are then
 * validated with the **same** zod schemas as the JSON importer, so a CSV and a
 * JSON import cannot disagree about what a valid row is.
 */
import Papa from "papaparse";
import { z } from "zod";
import type {
  BodyWeight,
  Equipment,
  Exercise,
  Gym,
  MuscleGroup,
  Plate,
  Profile,
  SetType,
  Split,
  SplitDay,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import { emptyPlan, type ExistingRows, type ImportPlan, type ImportStrategy } from "./types";
import { finalizeCounts } from "./v1-csv";
import {
  bodyWeightSchema,
  equipmentSchema,
  exerciseSchema,
  gymSchema,
  muscleGroupSchema,
  plateSchema,
  profileSchema,
  setSchema,
  setTypeSchema,
  splitDaySchema,
  splitSchema,
  workoutExerciseSchema,
  workoutSchema,
} from "./v2-json-schemas";
import { LIST_SEPARATOR, SECTION_MARKERS } from "./v2-csv-sections";

type CsvRow = Record<string, string>;

const cell = (row: CsvRow, column: string) => (row[column] ?? "").trim();
const numOf = (row: CsvRow, column: string, fallback = 0) => {
  const raw = cell(row, column);
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const numOrNull = (row: CsvRow, column: string) => {
  const raw = cell(row, column);
  if (!raw) return null;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : null;
};
const boolOf = (row: CsvRow, column: string) => cell(row, column).toLowerCase() === "true";
const strOrNull = (row: CsvRow, column: string) => cell(row, column) || null;
const listOf = (row: CsvRow, column: string) =>
  cell(row, column)
    .split(LIST_SEPARATOR)
    .map((value) => value.trim())
    .filter(Boolean);

/** The four columns every section repeats, plus the null tombstone. */
function baseFromCsv(row: CsvRow) {
  return {
    id: cell(row, "ID"),
    user_id: cell(row, "User ID"),
    created_at: cell(row, "Created At"),
    updated_at: cell(row, "Updated At"),
    deleted_at: null,
  };
}

/** Split the document into sections keyed by marker. */
export function splitIntoSections(text: string): Map<string, string[]> {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const markers = new Set<string>(Object.values(SECTION_MARKERS));
  const out = new Map<string, string[]>();

  let current: string | null = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (markers.has(trimmed)) {
      current = trimmed;
      out.set(trimmed, []);
      continue;
    }
    // The leading `PEAKHEALTH EXPORT v2` banner is skipped because `current` is null.
    if (current !== null && trimmed.length > 0) {
      (out.get(current) as string[]).push(line);
    }
  }

  return out;
}

/** Parse one section's rows. An absent section yields no rows. */
export function parseSection(sections: Map<string, string[]>, marker: string): CsvRow[] {
  const lines = sections.get(marker);
  if (!lines || lines.length === 0) return [];

  return Papa.parse<CsvRow>(lines.join("\n"), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  }).data;
}

/**
 * Validate and merge-filter a table.
 *
 * A row failing validation is reported and skipped; a row already present is
 * dropped in merge mode. Both behaviours match the JSON importer.
 */
function collect<T extends { id: string }>(
  schema: z.ZodType<T>,
  rows: unknown[],
  label: string,
  plan: ImportPlan,
  existingIds: Set<string>,
  strategy: ImportStrategy,
): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      plan.report.skipped.push(
        `${label} row skipped (${issue.path.join(".") || "root"}: ${issue.message})`,
      );
      continue;
    }
    if (strategy === "merge" && existingIds.has(parsed.data.id)) continue;
    out.push(parsed.data);
  }
  return out;
}

/** The profile is `Key,Value` pairs, so adding a field never changes the shape. */
function readProfile(rows: CsvRow[], plan: ImportPlan): Profile | undefined {
  if (rows.length === 0) return undefined;

  const map = new Map(rows.map((row) => [cell(row, "Key"), cell(row, "Value")]));

  const candidate = {
    id: map.get("id") ?? "",
    user_id: map.get("user_id") ?? "",
    created_at: map.get("created_at") ?? "",
    updated_at: map.get("updated_at") ?? "",
    deleted_at: null,
    username: map.get("username") ?? "",
    avatar_url: map.get("avatar_url") || null,
    dob: map.get("dob") || null,
    gender: map.get("gender") ?? "",
    weight_unit: map.get("weight_unit") ?? "",
    theme_mode: map.get("theme_mode") ?? "",
    accent: map.get("accent") ?? "",
    nav_orientation: map.get("nav_orientation") ?? "",
    last_gym_id: map.get("last_gym_id") || null,
  };

  const parsed = profileSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    plan.report.skipped.push(
      `Profile skipped (${issue.path.join(".") || "root"}: ${issue.message})`,
    );
    return undefined;
  }
  return parsed.data;
}

interface WorkoutLog {
  workouts: Workout[];
  links: WorkoutExercise[];
  sets: WorkoutSet[];
}

/**
 * Rebuild workouts, their exercise links and their sets from the set-level rows.
 *
 * Rows are grouped by `Workout ID`, then by `Workout Exercise ID`. A blank child id
 * means "this workout had no sets", which simply stops the descent at that level —
 * that is how an empty workout survives the round-trip.
 */
function readWorkoutLog(rows: CsvRow[], plan: ImportPlan): WorkoutLog {
  const byWorkout = new Map<string, CsvRow[]>();
  for (const row of rows) {
    const id = cell(row, "Workout ID");
    if (!id) continue;
    byWorkout.set(id, [...(byWorkout.get(id) ?? []), row]);
  }

  const workouts: Workout[] = [];
  const links: WorkoutExercise[] = [];
  const sets: WorkoutSet[] = [];

  for (const [workoutId, workoutRows] of byWorkout) {
    const head = workoutRows[0];

    const parsedWorkout = workoutSchema.safeParse({
      id: workoutId,
      user_id: cell(head, "Workout User ID"),
      created_at: cell(head, "Workout Created At"),
      updated_at: cell(head, "Workout Updated At"),
      deleted_at: null,
      title: cell(head, "Workout Title"),
      status: cell(head, "Status"),
      started_at: cell(head, "Started At"),
      ended_at: strOrNull(head, "Ended At"),
      paused_at: null,
      paused_total_seconds: numOf(head, "Paused Total Seconds"),
      duration_seconds: numOrNull(head, "Duration Seconds"),
      gym_id: strOrNull(head, "Gym ID"),
      gym_other: strOrNull(head, "Gym Other"),
      split_day_id: strOrNull(head, "Split Day ID"),
      focus_label: cell(head, "Focus"),
      notes: cell(head, "Workout Notes"),
    });

    if (!parsedWorkout.success) {
      const issue = parsedWorkout.error.issues[0];
      plan.report.skipped.push(
        `Workout skipped (${issue.path.join(".") || "root"}: ${issue.message})`,
      );
      continue;
    }
    workouts.push(parsedWorkout.data);

    const byLink = new Map<string, CsvRow[]>();
    for (const row of workoutRows) {
      const linkId = cell(row, "Workout Exercise ID");
      if (!linkId) continue;
      byLink.set(linkId, [...(byLink.get(linkId) ?? []), row]);
    }

    for (const [linkId, linkRows] of byLink) {
      const linkHead = linkRows[0];

      const parsedLink = workoutExerciseSchema.safeParse({
        id: linkId,
        user_id: cell(linkHead, "Workout User ID"),
        created_at: cell(linkHead, "Workout Created At"),
        updated_at: cell(linkHead, "Workout Updated At"),
        deleted_at: null,
        workout_id: workoutId,
        exercise_id: cell(linkHead, "Exercise ID"),
        // An explicit column, because `Set` is the position *within* the exercise
        // and cannot say where the exercise sits in the workout.
        position: numOf(linkHead, "Exercise Position"),
        notes: cell(linkHead, "Exercise Notes"),
      });

      if (!parsedLink.success) {
        const issue = parsedLink.error.issues[0];
        plan.report.skipped.push(
          `Exercise link skipped (${issue.path.join(".") || "root"}: ${issue.message})`,
        );
        continue;
      }
      links.push(parsedLink.data);

      for (const row of linkRows) {
        const setId = cell(row, "Set ID");
        if (!setId) continue;

        let plateConfig: unknown = null;
        const rawPlates = cell(row, "Plate Config");
        if (rawPlates) {
          try {
            plateConfig = JSON.parse(rawPlates);
          } catch {
            plan.report.skipped.push(
              `Set ${setId} kept, but its plate config was unparseable and was dropped`,
            );
          }
        }

        const parsedSet = setSchema.safeParse({
          id: setId,
          user_id: cell(row, "Workout User ID"),
          created_at: cell(row, "Workout Created At"),
          updated_at: cell(row, "Workout Updated At"),
          deleted_at: null,
          workout_exercise_id: linkId,
          position: numOf(row, "Set"),
          set_type_id: cell(row, "Set Type ID"),
          weight: numOf(row, "Weight"),
          reps: numOf(row, "Reps"),
          duration_seconds: numOrNull(row, "Time"),
          distance: numOrNull(row, "Distance"),
          speed: numOrNull(row, "Speed"),
          completed: boolOf(row, "Completed"),
          completed_at: strOrNull(row, "Completed At"),
          plate_config: plateConfig,
        });

        if (!parsedSet.success) {
          const issue = parsedSet.error.issues[0];
          plan.report.skipped.push(
            `Set skipped (${issue.path.join(".") || "root"}: ${issue.message})`,
          );
          continue;
        }
        sets.push(parsedSet.data);
      }
    }
  }

  return { workouts, links, sets };
}

export function importV2Csv(
  text: string,
  existing: ExistingRows,
  strategy: ImportStrategy,
): ImportPlan {
  const plan = emptyPlan("v2-csv");
  const sections = splitIntoSections(text);
  const rowsOf = (marker: string) => parseSection(sections, marker);

  const existingIds = {
    gyms: new Set(existing.gyms.map((row) => row.id)),
    muscleGroups: new Set(existing.muscleGroups.map((row) => row.id)),
    equipment: new Set(existing.equipment.map((row) => row.id)),
    setTypes: new Set(existing.setTypes.map((row) => row.id)),
    plates: new Set(existing.plates.map((row) => row.id)),
    exercises: new Set(existing.exercises.map((row) => row.id)),
  };

  const profile = readProfile(rowsOf(SECTION_MARKERS.profile), plan);
  if (profile) plan.profile = profile;

  plan.gyms = collect<Gym>(
    gymSchema,
    rowsOf(SECTION_MARKERS.gyms).map((row) => ({ ...baseFromCsv(row), name: cell(row, "Name") })),
    "Gym",
    plan,
    existingIds.gyms,
    strategy,
  );

  plan.muscleGroups = collect<MuscleGroup>(
    muscleGroupSchema,
    rowsOf(SECTION_MARKERS.muscleGroups).map((row) => ({
      ...baseFromCsv(row),
      name: cell(row, "Name"),
    })),
    "Muscle group",
    plan,
    existingIds.muscleGroups,
    strategy,
  );

  plan.equipment = collect<Equipment>(
    equipmentSchema,
    rowsOf(SECTION_MARKERS.equipment).map((row) => ({
      ...baseFromCsv(row),
      name: cell(row, "Name"),
      gym_ids: listOf(row, "Gym IDs"),
    })),
    "Equipment",
    plan,
    existingIds.equipment,
    strategy,
  );

  plan.setTypes = collect<SetType>(
    setTypeSchema,
    rowsOf(SECTION_MARKERS.setTypes).map((row) => ({
      ...baseFromCsv(row),
      name: cell(row, "Name"),
      counts_for_prs: boolOf(row, "Counts For PRs"),
      sort_order: numOf(row, "Sort Order"),
    })),
    "Rep type",
    plan,
    existingIds.setTypes,
    strategy,
  );

  plan.plates = collect<Plate>(
    plateSchema,
    rowsOf(SECTION_MARKERS.plates).map((row) => ({
      ...baseFromCsv(row),
      weight: numOf(row, "Weight"),
      unit: cell(row, "Unit"),
    })),
    "Plate",
    plan,
    existingIds.plates,
    strategy,
  );

  plan.exercises = collect<Exercise>(
    exerciseSchema,
    rowsOf(SECTION_MARKERS.exercises).map((row) => ({
      ...baseFromCsv(row),
      name: cell(row, "Name"),
      type: cell(row, "Type"),
      equipment_id: strOrNull(row, "Equipment ID"),
      muscle_group_ids: listOf(row, "Muscle Group IDs"),
      notes: cell(row, "Notes"),
      plate_calc_enabled: boolOf(row, "Plate Calc"),
      bar_weight: numOf(row, "Bar Weight"),
      plate_mode: cell(row, "Plate Mode"),
    })),
    "Exercise",
    plan,
    existingIds.exercises,
    strategy,
  );

  plan.splits = collect<Split>(
    splitSchema,
    rowsOf(SECTION_MARKERS.splits).map((row) => ({
      ...baseFromCsv(row),
      name: cell(row, "Name"),
      is_active: boolOf(row, "Is Active"),
    })),
    "Split",
    plan,
    new Set<string>(),
    strategy,
  );

  plan.splitDays = collect<SplitDay>(
    splitDaySchema,
    rowsOf(SECTION_MARKERS.splitDays).map((row) => ({
      ...baseFromCsv(row),
      split_id: cell(row, "Split ID"),
      name: cell(row, "Name"),
      position: numOf(row, "Position"),
      muscle_group_ids: listOf(row, "Muscle Group IDs"),
    })),
    "Split day",
    plan,
    new Set<string>(),
    strategy,
  );

  plan.bodyWeights = collect<BodyWeight>(
    bodyWeightSchema,
    rowsOf(SECTION_MARKERS.bodyWeights).map((row) => ({
      ...baseFromCsv(row),
      measured_at: cell(row, "Measured At"),
      weight: numOf(row, "Weight"),
    })),
    "Body weight",
    plan,
    new Set((existing.bodyWeights ?? []).map((row) => row.id)),
    strategy,
  );

  const log = readWorkoutLog(rowsOf(SECTION_MARKERS.workoutLog), plan);
  plan.workouts = log.workouts;
  plan.workoutExercises = log.links;
  plan.sets = log.sets;

  // Merge mode: drop children whose parent workout is already stored, so a set
  // can never end up pointing at a workout the database already has.
  if (strategy === "merge") {
    const existingWorkoutIds = new Set((existing.workouts ?? []).map((row) => row.id));
    plan.workoutExercises = plan.workoutExercises.filter(
      (row) => !existingWorkoutIds.has(row.workout_id),
    );
    const keptLinks = new Set(plan.workoutExercises.map((row) => row.id));
    plan.sets = plan.sets.filter((row) => keptLinks.has(row.workout_exercise_id));
  }

  // A non-completed workout in the file becomes the live one (§10.1).
  const unfinished = plan.workouts.find((row) => row.status !== "completed");
  plan.activeWorkoutId = unfinished?.id ?? null;

  plan.report.warnings.push(
    "PR records are rebuilt from the imported sets, not restored from the file.",
  );

  return finalizeCounts(plan);
}

/**
 * v2 JSON import (§10.3). **Pure**, like the v1 mappers: it validates and returns
 * an `ImportPlan`, so the dry-run preview is free and nothing is written until
 * apply.
 *
 * Rows that fail validation are skipped and reported rather than aborting the
 * whole file — a backup with one bad row should still restore the other 99%.
 */
import { z } from "zod";
import { emptyPlan, type ExistingRows, type ImportPlan, type ImportStrategy } from "./types";
import { finalizeCounts } from "./v1-csv";
import {
  bodyWeightSchema,
  equipmentSchema,
  exerciseSchema,
  gymSchema,
  muscleGroupSchema,
  plateSchema,
  setSchema,
  setTypeSchema,
  splitDaySchema,
  splitSchema,
  v2FileSchema,
  workoutExerciseSchema,
  workoutSchema,
} from "./v2-json-schemas";

/** Validate a table's rows, skipping and reporting the ones that fail. */
function parseRows<T>(
  schema: z.ZodType<T>,
  rows: unknown[],
  label: string,
  plan: ImportPlan,
): T[] {
  const out: T[] = [];
  for (const row of rows) {
    const result = schema.safeParse(row);
    if (result.success) {
      out.push(result.data);
    } else {
      const issue = result.error.issues[0];
      plan.report.skipped.push(
        `${label} row skipped (${issue.path.join(".") || "root"}: ${issue.message})`,
      );
    }
  }
  return out;
}

/**
 * §10.3 merge mode: a row whose id is already stored is dropped, because the
 * stored copy is at least as new. Replace mode keeps everything.
 */
function mergeFilter<T extends { id: string }>(
  rows: T[],
  existingIds: Set<string>,
  strategy: ImportStrategy,
): T[] {
  if (strategy === "replace") return rows;
  return rows.filter((row) => !existingIds.has(row.id));
}

export function importV2Json(
  raw: unknown,
  existing: ExistingRows,
  strategy: ImportStrategy,
): ImportPlan {
  const plan = emptyPlan("v2-json");

  const file = v2FileSchema.safeParse(raw);
  if (!file.success) {
    plan.report.skipped.push(`Not a valid v2 export: ${file.error.issues[0].message}`);
    return plan;
  }

  const data = file.data;
  const report = plan.report;

  if (data.profile) {
    plan.profile = data.profile;
  }

  const ids = {
    gyms: new Set(existing.gyms.map((row) => row.id)),
    muscleGroups: new Set(existing.muscleGroups.map((row) => row.id)),
    equipment: new Set(existing.equipment.map((row) => row.id)),
    setTypes: new Set(existing.setTypes.map((row) => row.id)),
    plates: new Set(existing.plates.map((row) => row.id)),
    exercises: new Set(existing.exercises.map((row) => row.id)),
  };

  plan.gyms = mergeFilter(parseRows(gymSchema, data.gyms, "Gym", plan), ids.gyms, strategy);
  plan.muscleGroups = mergeFilter(
    parseRows(muscleGroupSchema, data.muscleGroups, "Muscle group", plan),
    ids.muscleGroups,
    strategy,
  );
  plan.equipment = mergeFilter(
    parseRows(equipmentSchema, data.equipment, "Equipment", plan),
    ids.equipment,
    strategy,
  );
  plan.setTypes = mergeFilter(
    parseRows(setTypeSchema, data.setTypes, "Rep type", plan),
    ids.setTypes,
    strategy,
  );
  plan.plates = mergeFilter(
    parseRows(plateSchema, data.plates, "Plate", plan),
    ids.plates,
    strategy,
  );
  plan.exercises = mergeFilter(
    parseRows(exerciseSchema, data.exercises, "Exercise", plan),
    ids.exercises,
    strategy,
  );

  plan.splits = parseRows(splitSchema, data.splits, "Split", plan);
  plan.splitDays = parseRows(splitDaySchema, data.splitDays, "Split day", plan);

  const existingWorkoutIds = new Set((existing.workouts ?? []).map((row) => row.id));
  plan.workouts = mergeFilter(
    parseRows(workoutSchema, data.workouts, "Workout", plan),
    existingWorkoutIds,
    strategy,
  );
  plan.workoutExercises = parseRows(
    workoutExerciseSchema,
    data.workoutExercises,
    "Workout exercise",
    plan,
  );
  plan.sets = parseRows(setSchema, data.sets, "Set", plan);
  plan.bodyWeights = mergeFilter(
    parseRows(bodyWeightSchema, data.bodyWeights, "Body weight", plan),
    new Set((existing.bodyWeights ?? []).map((row) => row.id)),
    strategy,
  );

  // Merge mode must not attach child rows to a workout that was not re-imported,
  // which would leave sets pointing at a workout the database already has.
  if (strategy === "merge") {
    const keptWorkouts = new Set(plan.workouts.map((row) => row.id));
    plan.workoutExercises = plan.workoutExercises.filter((row) =>
      keptWorkouts.has(row.workout_id),
    );
    const keptLinks = new Set(plan.workoutExercises.map((row) => row.id));
    plan.sets = plan.sets.filter((row) => keptLinks.has(row.workout_exercise_id));
  }

  // An unfinished workout in the backup becomes the live one (§10.1).
  const unfinished = plan.workouts.find((row) => row.status !== "completed");
  plan.activeWorkoutId = unfinished?.id ?? null;

  report.warnings.push(
    "PR records are rebuilt from the imported sets, not restored from the file.",
  );
  if (plan.activeWorkoutId) {
    report.warnings.push(
      "The backup contained an unfinished workout; it was imported as your live workout.",
    );
  }

  return finalizeCounts(plan);
}

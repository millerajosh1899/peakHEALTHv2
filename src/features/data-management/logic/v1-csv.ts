/**
 * v1 CSV → ImportPlan (§10.2). **Pure**.
 *
 * The pieces live in `v1-csv-parse.ts`, `v1-csv-bodyweight.ts` and
 * `v1-csv-workouts.ts`; this assembles them and fills in the counts.
 */
import { mapCsvBodyWeights } from "./v1-csv-bodyweight";
import { mapCsvWorkoutLog } from "./v1-csv-workouts";
import type { V1CsvSections } from "./v1-csv-parse";
import type { ExistingRows, ImportPlan, ImportStrategy } from "./types";
import { emptyPlan } from "./types";

/** Recompute the plan's counts from the rows it will actually write. */
export function finalizeCounts(plan: ImportPlan): ImportPlan {
  plan.report.counts = {
    ...plan.report.counts,
    gyms: plan.gyms.length,
    muscleGroups: plan.muscleGroups.length,
    equipment: plan.equipment.length,
    setTypes: plan.setTypes.length,
    plates: plan.plates.length,
    exercises: plan.exercises.length,
    splits: plan.splits.length,
    splitDays: plan.splitDays.length,
    workouts: plan.workouts.length,
    workoutExercises: plan.workoutExercises.length,
    sets: plan.sets.length,
    bodyWeights: plan.bodyWeights.length,
  };
  return plan;
}

export function importV1Csv(
  sections: V1CsvSections,
  existing: ExistingRows,
  strategy: ImportStrategy,
): ImportPlan {
  const plan = emptyPlan("v1-csv");

  plan.bodyWeights = mapCsvBodyWeights(sections.bodyWeight, existing, strategy, plan.report);
  mapCsvWorkoutLog(sections.workoutLog, existing, strategy, plan);

  return finalizeCounts(plan);
}

/**
 * v1 JSON → ImportPlan (§10.1). **Pure**: the caller supplies what is already
 * stored, and gets back the exact rows to write plus a report.
 */
import type { ExistingRows, ImportPlan, ImportStrategy } from "./types";
import { emptyPlan } from "./types";
import { localDayKey } from "@/lib/dates";
import { createCollector } from "./collector";
import { equipmentDefaults, mapV1Exercises, type V1Exercise, type V1EquipmentType } from "./v1-json-exercises";
import { mapV1History, type MappedHistory } from "./v1-json-history";
import {
  mapV1ActiveWorkout,
  mapV1WeightLogs,
} from "./v1-json-history-sets";
import { mapV1Settings, type V1Settings } from "./v1-json-settings";
import type { V1HistoryEntry, V1WeightLog } from "./v1-json-timing";

export interface V1JsonDocument {
  exercises?: V1Exercise[];
  history?: V1HistoryEntry[];
  weightLogs?: V1WeightLog[];
  activeWorkout?: (V1HistoryEntry & { isCompleted?: boolean }) | null;
  settings?: V1Settings;
}

/**
 * Map a legacy v1 export.
 *
 * Order matters: settings create the gyms and muscle groups that history rows
 * reference, then exercises resolve their equipment and muscles, then history
 * resolves both by legacy id.
 */
export function importV1Json(
  document: V1JsonDocument,
  existing: ExistingRows,
  strategy: ImportStrategy = "merge",
): ImportPlan {
  const plan = emptyPlan("v1-json");
  const collector = createCollector(existing, "v1-json");
  // Share one report object, so counts and warnings raised by the mappers land on
  // the plan the caller actually reads.
  collector.report = plan.report;

  const settings = document.settings ?? {};
  const mappedSettings = mapV1Settings(collector, existing, settings);

  if (Object.keys(mappedSettings.profile).length > 0) {
    plan.profile = mappedSettings.profile;
  }

  const defaults = equipmentDefaults(settings.equipmentTypes as V1EquipmentType[] ?? []);
  mapV1Exercises(collector, existing, document.exercises ?? [], defaults);

  const history: MappedHistory = mapV1History(
    collector,
    existing,
    document.history ?? [],
    mappedSettings.splitDays,
  );

  const activeWorkout = mapV1ActiveWorkout(
    collector,
    existing,
    document.activeWorkout,
    mappedSettings.splitDays,
  );

  plan.gyms = collector.gyms;
  plan.muscleGroups = collector.muscleGroups;
  plan.equipment = collector.equipment;
  plan.setTypes = collector.setTypes;
  plan.plates = collector.plates;
  plan.exercises = collector.exercises;
  plan.splits = collector.splits;
  plan.splitDays = collector.splitDays;
  plan.workouts = activeWorkout ? [...history.workouts, activeWorkout] : history.workouts;
  plan.workoutExercises = history.workoutExercises;
  plan.sets = history.sets;
  plan.bodyWeights = mapV1WeightLogs(document.weightLogs ?? []);
  plan.activeWorkoutId = activeWorkout?.id ?? null;

  /**
   * §10.1 merge mode: skip history that is already stored.
   *
   * Workouts keep their legacy ids, so a re-import overwrites them — but their
   * exercise links and sets are rebuilt with **fresh UUIDs every time**, so
   * without this a second merge import silently **doubles** the whole history.
   * (It also made the PR rebuild crawl, because the doubled set count is what the
   * board builder's cost is quadratic in.)
   *
   * The key is the local day plus the title, matching the v1 CSV rule (§10.2).
   */
  if (strategy === "merge") {
    const keyOf = (workout: { started_at: string; title: string }) =>
      `${localDayKey(workout.started_at)}|${workout.title.toLowerCase()}`;

    const existingKeys = new Set((existing.workouts ?? []).map(keyOf));

    const keepWorkout = new Set(
      plan.workouts.filter((workout) => !existingKeys.has(keyOf(workout))).map((w) => w.id),
    );

    const skipped = plan.workouts.length - keepWorkout.size;

    plan.workouts = plan.workouts.filter((workout) => keepWorkout.has(workout.id));
    plan.workoutExercises = plan.workoutExercises.filter((link) =>
      keepWorkout.has(link.workout_id),
    );

    const keepLink = new Set(plan.workoutExercises.map((link) => link.id));
    plan.sets = plan.sets.filter((set) => keepLink.has(set.workout_exercise_id));

    if (plan.activeWorkoutId && !keepWorkout.has(plan.activeWorkoutId)) {
      plan.activeWorkoutId = null;
    }

    if (skipped > 0) {
      plan.report.warnings.push(
        `${skipped} workout${skipped === 1 ? "" : "s"} already existed on the same day with the same title and ${skipped === 1 ? "was" : "were"} skipped.`,
      );
    }

    // Recount: the history mapper's totals were computed before this filter.
    plan.report.counts.workouts = plan.workouts.length;
    plan.report.counts.workoutExercises = plan.workoutExercises.length;
    plan.report.counts.sets = plan.sets.length;
  }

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
    bodyWeights: plan.bodyWeights.length,
  };

  if (collector.createdSetTypes.length > 0) {
    collector.report.needsReview.push(
      `New rep types created from legacy values: ${collector.createdSetTypes.join(", ")}. Check whether each should count for PRs.`,
    );
  }

  if (activeWorkout) {
    collector.report.warnings.push(
      "An unfinished workout was found. Resume or discard it from the workout screen.",
    );
  }

  return plan;
}

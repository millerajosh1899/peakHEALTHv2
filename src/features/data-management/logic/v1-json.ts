/**
 * v1 JSON → ImportPlan (§10.1). **Pure**: the caller supplies what is already
 * stored, and gets back the exact rows to write plus a report.
 */
import type { ImportPlan } from "./types";
import { emptyPlan } from "./types";
import { createCollector } from "./collector";
import { equipmentDefaults, mapV1Exercises, type V1Exercise, type V1EquipmentType } from "./v1-json-exercises";
import { mapV1History, type MappedHistory } from "./v1-json-history";
import {
  mapV1ActiveWorkout,
  mapV1WeightLogs,
} from "./v1-json-history-sets";
import { mapV1Settings, type V1Settings } from "./v1-json-settings";
import type { V1HistoryEntry, V1WeightLog } from "./v1-json-timing";
import type { ExistingRows } from "./types";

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

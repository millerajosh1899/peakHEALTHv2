/**
 * v1 JSON → exercises (§10.1). **Pure**.
 *
 * The tricky part is identity: legacy ids are short strings like `c1`, not UUIDs,
 * so a real UUID is generated and remembered in `collector.exerciseIdMap` for the
 * history rows that reference it (AD-9).
 */
import type { Exercise, ExerciseType, PlateMode } from "@/lib/db-types";
import { newRow } from "@/lib/row";
import { nameEquals } from "@/lib/sort";
import {
  ensureEquipment,
  ensureMuscleGroup,
  resolveExerciseId,
  type ImportCollector,
} from "./collector";
import type { ExistingRows } from "./types";

export interface V1Exercise {
  id: string;
  name: string;
  type?: string;
  muscleGroups?: string[];
  equipment?: string;
}

export interface V1EquipmentType {
  name: string;
  usePlateCalculator?: boolean;
  barWeight?: number;
}

/** §10.1: `"Weight Lifting"` → `weight`, `"Cardio"` → `cardio`. */
export function mapExerciseType(value: string | undefined): ExerciseType {
  return value === "Cardio" ? "cardio" : "weight";
}

interface EquipmentDefaults {
  plateCalcEnabled: boolean;
  barWeight: number;
}

/** Index the legacy equipment types so exercises can inherit their plate setup. */
export function equipmentDefaults(
  equipmentTypes: V1EquipmentType[],
): Map<string, EquipmentDefaults> {
  const map = new Map<string, EquipmentDefaults>();
  for (const type of equipmentTypes) {
    map.set(type.name.toLowerCase(), {
      plateCalcEnabled: Boolean(type.usePlateCalculator),
      barWeight: type.barWeight ?? 0,
    });
  }
  return map;
}

/** True when two legacy exercises are the same movement and can be merged. */
function isSameMovement(
  a: { type: ExerciseType; equipmentId: string | null; muscleIds: string[] },
  b: { type: ExerciseType; equipmentId: string | null; muscleIds: string[] },
): boolean {
  if (a.type !== b.type) return false;
  if (a.equipmentId !== b.equipmentId) return false;
  const left = [...a.muscleIds].sort().join(",");
  const right = [...b.muscleIds].sort().join(",");
  return left === right;
}

/**
 * Map legacy exercises.
 *
 * Duplicate names (case-insensitive) are handled per §10.1: an identical movement
 * is **merged** and its references remapped; a different one gets a `" (2)"`
 * suffix. Both cases are reported.
 */
export function mapV1Exercises(
  collector: ImportCollector,
  existing: ExistingRows,
  exercises: V1Exercise[],
  defaults: Map<string, EquipmentDefaults>,
): Exercise[] {
  for (const legacy of exercises) {
    const name = (legacy.name ?? "").trim();
    if (!name) {
      collector.report.skipped.push("An exercise with no name was skipped");
      continue;
    }

    const type = mapExerciseType(legacy.type);
    const equipmentName = legacy.equipment?.trim();
    const equipment = equipmentName
      ? ensureEquipment(collector, existing, equipmentName)
      : null;
    const muscleIds = (legacy.muscleGroups ?? []).map(
      (groupName) => ensureMuscleGroup(collector, existing, groupName).id,
    );

    const setup = equipmentName
      ? (defaults.get(equipmentName.toLowerCase()) ?? { plateCalcEnabled: false, barWeight: 0 })
      : { plateCalcEnabled: false, barWeight: 0 };

    // An existing row from this run or from the database with the same name.
    const clash =
      collector.exercises.find((row) => nameEquals(row.name, name)) ??
      existing.exercises.find((row) => nameEquals(row.name, name));

    if (clash) {
      const same = isSameMovement(
        { type, equipmentId: equipment?.id ?? null, muscleIds },
        { type: clash.type, equipmentId: clash.equipment_id, muscleIds: clash.muscle_group_ids },
      );

      if (same) {
        collector.report.duplicateExercises.push(`"${name}" merged into one exercise`);
        collector.exerciseIdMap.set(legacy.id, clash.id);
        continue;
      }

      const suffixed = `${name} (2)`;
      collector.report.duplicateExercises.push(
        `"${name}" kept separately as "${suffixed}" (different type, equipment or muscles)`,
      );

      const exercise = buildExercise(suffixed, type, equipment?.id ?? null, muscleIds, setup);
      collector.exercises.push(exercise);
      collector.exerciseIdMap.set(legacy.id, exercise.id);
      continue;
    }

    const exercise = buildExercise(name, type, equipment?.id ?? null, muscleIds, setup);
    // Reuse the mapped UUID so the id is stable for the history rows.
    exercise.id = resolveExerciseId(collector, legacy.id);
    collector.exercises.push(exercise);
  }

  return collector.exercises;
}

function buildExercise(
  name: string,
  type: ExerciseType,
  equipmentId: string | null,
  muscleIds: string[],
  setup: EquipmentDefaults,
): Exercise {
  const plateMode: PlateMode = "per_side";
  return {
    ...newRow(),
    name,
    type,
    equipment_id: equipmentId,
    muscle_group_ids: muscleIds,
    notes: "",
    // §10.1: the legacy equipment type's plate settings move to the exercise.
    plate_calc_enabled: setup.plateCalcEnabled,
    bar_weight: setup.barWeight,
    plate_mode: plateMode,
  } as Exercise;
}

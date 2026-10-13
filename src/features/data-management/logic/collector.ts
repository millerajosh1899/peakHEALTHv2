/**
 * A mutable collector for one import run.
 *
 * Both the v1 mappers and the v2 importers need the same primitive: "resolve this
 * name to an id, creating the row if it is genuinely new". Doing that in one place
 * means re-imports match instead of duplicating, and it keeps the mappers pure —
 * the collector is just an object the caller owns.
 */
import type {
  Equipment,
  Exercise,
  Gym,
  MuscleGroup,
  Plate,
  SetType,
  Split,
  SplitDay,
  WeightUnit,
} from "@/lib/db-types";
import { newId } from "@/lib/ids";
import { newRow } from "@/lib/row";
import { findByName, nameEquals } from "@/lib/sort";
import type { ExistingRows, ImportReport } from "./types";
import { emptyReport, type ImportFormat } from "./types";

export interface ImportCollector {
  report: ImportReport;
  gyms: Gym[];
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  setTypes: SetType[];
  plates: Plate[];
  exercises: Exercise[];
  splits: Split[];
  splitDays: SplitDay[];
  /** Legacy id -> newly generated id, for rows that were not UUIDs (AD-9). */
  exerciseIdMap: Map<string, string>;
  /** Legacy gym id -> id, since v1 gym ids are reused verbatim. */
  gymIdMap: Map<string, string>;
  /** Set types the import had to invent, reported as needing review. */
  createdSetTypes: string[];
}

export function createCollector(existing: ExistingRows, format: ImportFormat): ImportCollector {
  return {
    report: emptyReport(format),
    gyms: [],
    muscleGroups: [],
    equipment: [],
    setTypes: [],
    plates: [],
    exercises: [],
    splits: [],
    splitDays: [],
    exerciseIdMap: new Map(),
    gymIdMap: new Map(),
    createdSetTypes: [],
  };
}

/** Look in rows created by this run first, then in what was already stored. */
function findIn<T>(
  created: T[],
  existing: T[],
  name: string,
  getName: (row: T) => string,
): T | undefined {
  return findByName(created, name, getName) ?? findByName(existing, name, getName);
}

export function ensureGym(
  collector: ImportCollector,
  existing: ExistingRows,
  name: string,
): Gym {
  const trimmed = name.trim();
  const found = findIn(collector.gyms, existing.gyms, trimmed, (gym) => gym.name);
  if (found) return found;

  const gym = { ...newRow(), name: trimmed } as Gym;
  collector.gyms.push(gym);
  return gym;
}

export function ensureMuscleGroup(
  collector: ImportCollector,
  existing: ExistingRows,
  name: string,
): MuscleGroup {
  const trimmed = name.trim();
  const found = findIn(
    collector.muscleGroups,
    existing.muscleGroups,
    trimmed,
    (group) => group.name,
  );
  if (found) return found;

  const group = { ...newRow(), name: trimmed } as MuscleGroup;
  collector.muscleGroups.push(group);
  return group;
}

export function ensureEquipment(
  collector: ImportCollector,
  existing: ExistingRows,
  name: string,
): Equipment {
  const trimmed = name.trim();
  const found = findIn(collector.equipment, existing.equipment, trimmed, (item) => item.name);
  if (found) return found;

  // §10.1: imported equipment is available at all gyms.
  const item = { ...newRow(), name: trimmed, gym_ids: [] } as Equipment;
  collector.equipment.push(item);
  return item;
}

/**
 * Set types the seed creates. A legacy value that resolves to one of these is
 * **not** reported as invented, even when the row is created during this import —
 * otherwise a first import would flag "Working Set" as needing review.
 */
const CANONICAL_SET_TYPES = new Set([
  "Working Set",
  "Warm-up",
  "Drop Set",
  "Cool-down",
]);

/**
 * Resolve a set type by name.
 *
 * §10.1: an unknown legacy value creates a set type. Genuinely new names are
 * reported, because the new type's `counts_for_prs` is a guess.
 */
export function ensureSetType(
  collector: ImportCollector,
  existing: ExistingRows,
  name: string,
): SetType {
  const trimmed = name.trim();
  const found = findIn(collector.setTypes, existing.setTypes, trimmed, (type) => type.name);
  if (found) return found;

  const type = {
    ...newRow(),
    name: trimmed,
    // Default to counting, then report it so the user can check.
    counts_for_prs: true,
    sort_order: existing.setTypes.length + collector.setTypes.length,
  } as SetType;

  collector.setTypes.push(type);
  if (!CANONICAL_SET_TYPES.has(trimmed)) {
    collector.createdSetTypes.push(trimmed);
  }
  return type;
}

export function ensurePlate(
  collector: ImportCollector,
  existing: ExistingRows,
  weight: number,
  unit: WeightUnit,
): void {
  const alreadyKnown =
    existing.plates.some((plate) => plate.weight === weight && plate.unit === unit) ||
    collector.plates.some((plate) => plate.weight === weight && plate.unit === unit);
  if (alreadyKnown) return;

  collector.plates.push({ ...newRow(), weight, unit } as Plate);
}

/** Map a legacy exercise id to a real UUID, generating one when needed (AD-9). */
export function resolveExerciseId(
  collector: ImportCollector,
  legacyId: string,
): string {
  const existing = collector.exerciseIdMap.get(legacyId);
  if (existing) return existing;

  const id = newId();
  collector.exerciseIdMap.set(legacyId, id);
  return id;
}

export function findExerciseByName(
  collector: ImportCollector,
  existing: ExistingRows,
  name: string,
): Exercise | undefined {
  return findIn(collector.exercises, existing.exercises, name, (exercise) => exercise.name);
}

export function hasName(rows: Array<{ name: string }>, name: string): boolean {
  return rows.some((row) => nameEquals(row.name, name));
}

export { newId, newRow };

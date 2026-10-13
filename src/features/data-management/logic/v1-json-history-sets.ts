/**
 * v1 set, body-weight and active-workout mapping (§10.1). **Pure**.
 */
import type { BodyWeight, SplitDay, Workout, WorkoutSet } from "@/lib/db-types";
import { newRow } from "@/lib/row";
import { nameEquals } from "@/lib/sort";
import { buildWorkoutTitle } from "@/features/workout/logic/title";
import { ensureSetType, type ImportCollector } from "./collector";
import type { ExistingRows } from "./types";
import {
  mapSetTypeName,
  parseLegacyTime,
  resolveFocusLabel,
  resolveV1Timing,
  type V1HistoryEntry,
  type V1Set,
  type V1WeightLog,
} from "./v1-json-timing";

/**
 * One legacy set → one `sets` row.
 *
 * §10.1: the id is kept, `position` is the array index, the type is matched by
 * name (creating one when unknown), `distance`/`speed` of 0 become null, and
 * `completed_at` is null because the legacy format has no completion timestamp.
 */
export function buildSet(
  collector: ImportCollector,
  existing: ExistingRows,
  workoutExerciseId: string,
  legacy: V1Set,
  position: number,
): WorkoutSet {
  const setType = ensureSetType(collector, existing, mapSetTypeName(legacy.type));
  const durationSeconds = parseLegacyTime(legacy.time);

  const weight = Number.isFinite(legacy.weight) ? (legacy.weight as number) : 0;
  const reps = Number.isFinite(legacy.reps) ? Math.round(legacy.reps as number) : 0;

  // Cardio rows are the ones carrying a time or a distance.
  const isCardio = durationSeconds !== null || Boolean(legacy.distance);
  const distance = isCardio ? (legacy.distance ?? null) : null;
  const speed = isCardio ? (legacy.speed ?? null) : null;

  const row = newRow();
  return {
    ...row,
    id: legacy.id ?? row.id,
    workout_exercise_id: workoutExerciseId,
    position,
    set_type_id: setType.id,
    weight,
    reps,
    duration_seconds: durationSeconds,
    distance: distance === 0 ? null : distance,
    speed: speed === 0 ? null : speed,
    completed: legacy.completed ?? true,
    completed_at: null,
    plate_config: null,
  } as WorkoutSet;
}

/** §10.1: `weightLogs[]` → `body_weights` with `measured_at = date`. */
export function mapV1WeightLogs(logs: V1WeightLog[]): BodyWeight[] {
  return logs
    .filter((log) => Boolean(log?.date) && Number.isFinite(log.value) && log.value > 0)
    .map((log) => {
      const row = newRow();
      return {
        ...row,
        id: log.id ?? row.id,
        measured_at: log.date,
        weight: log.value,
      } as BodyWeight;
    });
}

/**
 * §10.1: an `activeWorkout` with `isCompleted = false` becomes an active workout,
 * and the UI then prompts Resume or Discard.
 */
export function mapV1ActiveWorkout(
  collector: ImportCollector,
  existing: ExistingRows,
  active: V1HistoryEntry | null | undefined,
  splitDays: SplitDay[],
): Workout | null {
  if (!active?.id) return null;
  void existing;

  const timing = resolveV1Timing(active);
  const focus = resolveFocusLabel(active.focus);
  const splitDay = splitDays.find((day) => nameEquals(day.name, focus)) ?? null;

  const legacyGymId = (active.gymId ?? "").trim();
  const gymId = legacyGymId ? (collector.gymIdMap.get(legacyGymId) ?? null) : null;

  return {
    ...newRow(),
    id: active.id,
    title: active.title?.trim() || buildWorkoutTitle(focus, timing.startedAt),
    status: "active",
    started_at: timing.startedAt,
    ended_at: null,
    paused_at: null,
    paused_total_seconds: 0,
    duration_seconds: null,
    gym_id: gymId,
    gym_other: null,
    split_day_id: splitDay?.id ?? null,
    focus_label: focus,
    notes: active.notes ?? "",
  } as Workout;
}

/**
 * Assemble v1 history into workouts, exercises and sets (§10.1). **Pure**.
 *
 * The set-level and body-weight helpers live in `v1-json-history-sets.ts`.
 */
import type { SplitDay, Workout, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import { newRow } from "@/lib/row";
import { nameEquals } from "@/lib/sort";
import { buildWorkoutTitle } from "@/features/workout/logic/title";
import { ensureGym, resolveExerciseId, type ImportCollector } from "./collector";
import { buildSet } from "./v1-json-history-sets";
import type { ExistingRows } from "./types";
import {
  MAX_PLAUSIBLE_DURATION,
  MIN_PLAUSIBLE_DURATION,
  resolveFocusLabel,
  resolveV1Timing,
  type V1HistoryEntry,
} from "./v1-json-timing";

export interface MappedHistory {
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
}

/**
 * Map the legacy history array.
 *
 * Every legacy workout becomes `status='completed'`, and the legacy `id` and
 * `title` are kept, so a re-import is idempotent.
 */
export function mapV1History(
  collector: ImportCollector,
  existing: ExistingRows,
  history: V1HistoryEntry[],
  splitDays: SplitDay[],
): MappedHistory {
  const workouts: Workout[] = [];
  const workoutExercises: WorkoutExercise[] = [];
  const sets: WorkoutSet[] = [];

  let importedGymCount = 0;

  for (const entry of history) {
    if (!entry?.id) {
      collector.report.skipped.push("A history entry with no id was skipped");
      continue;
    }

    const timing = resolveV1Timing(entry);
    const focus = resolveFocusLabel(entry.focus);

    // §10.1: `focus` links to a split day when the name matches, case-insensitively.
    const splitDay = splitDays.find((day) => nameEquals(day.name, focus)) ?? null;

    // §10.1: `""` means no gym; an unknown id creates "Imported Gym {n}".
    let gymId: string | null = null;
    const legacyGymId = (entry.gymId ?? "").trim();
    if (legacyGymId) {
      const known = collector.gymIdMap.get(legacyGymId);
      if (known) {
        gymId = known;
      } else {
        importedGymCount += 1;
        const name = `Imported Gym ${importedGymCount}`;
        const gym = ensureGym(collector, existing, name);
        collector.gymIdMap.set(legacyGymId, gym.id);
        gymId = gym.id;
        collector.report.warnings.push(
          `Workout "${entry.title ?? entry.id}" referenced unknown gym "${legacyGymId}" — created "${name}"`,
        );
      }
    }

    if (timing.backFilled) {
      collector.report.warnings.push(
        `"${entry.title ?? entry.id}" was back-filled, so its date came from the title and its duration is unknown`,
      );
    }

    if (
      timing.durationSeconds !== null &&
      (timing.durationSeconds > MAX_PLAUSIBLE_DURATION ||
        timing.durationSeconds < MIN_PLAUSIBLE_DURATION)
    ) {
      collector.report.flaggedDurations.push(
        `"${entry.title ?? entry.id}" recorded ${Math.round(timing.durationSeconds / 60)} min (kept as-is)`,
      );
    }

    const workout: Workout = {
      ...newRow(),
      id: entry.id,
      title: entry.title?.trim() || buildWorkoutTitle(focus, timing.startedAt),
      status: "completed",
      started_at: timing.startedAt,
      ended_at: timing.endedAt,
      paused_at: null,
      paused_total_seconds: 0,
      duration_seconds: timing.durationSeconds,
      gym_id: gymId,
      gym_other: null,
      split_day_id: splitDay?.id ?? null,
      focus_label: focus,
      notes: entry.notes ?? "",
    } as Workout;
    workouts.push(workout);

    (entry.exercises ?? []).forEach((legacyExercise, exerciseIndex) => {
      const exerciseId = resolveExerciseId(collector, legacyExercise.exerciseId);

      const link: WorkoutExercise = {
        ...newRow(),
        workout_id: workout.id,
        exercise_id: exerciseId,
        position: exerciseIndex,
        notes: legacyExercise.notes ?? "",
      } as WorkoutExercise;
      workoutExercises.push(link);

      (legacyExercise.sets ?? []).forEach((legacySet, setIndex) => {
        sets.push(buildSet(collector, existing, link.id, legacySet, setIndex));
      });
    });
  }

  collector.report.counts.workouts = workouts.length;
  collector.report.counts.workoutExercises = workoutExercises.length;
  collector.report.counts.sets = sets.length;

  return { workouts, workoutExercises, sets };
}

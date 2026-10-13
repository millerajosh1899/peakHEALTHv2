/**
 * v1 CSV workout-log section (§10.2). **Pure**.
 *
 * The legacy CSV carries less than the JSON: no set type, no completed flag, no
 * start time, no duration, no workout notes, no split mapping and no gym ids. All
 * of those are defaulted and called out in the preview, so the user learns what
 * was lost instead of discovering it months later.
 */
import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import { newRow } from "@/lib/row";
import { localDayKey } from "@/lib/dates";
import { nameEquals } from "@/lib/sort";
import { focusLabelFromTitle } from "@/features/workout/logic/title";
import { createCollector, ensureGym, ensureSetType } from "./collector";
import { normalizeCsvNote, parseCsvDate } from "./v1-csv-parse";
import type { ExistingRows, ImportPlan, ImportStrategy } from "./types";

function numberOrNull(value: string | undefined): number | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

const text = (value: string | undefined) => (value ?? "").trim();

/** §10.2: an exercise is cardio when any of its rows carries time, distance or speed. */
export function csvExerciseIsCardio(rows: Array<Record<string, string>>): boolean {
  return rows.some((row) => {
    const time = numberOrNull(row.Time) ?? 0;
    const distance = numberOrNull(row.Distance) ?? 0;
    const speed = numberOrNull(row.Speed) ?? 0;
    return time > 0 || distance > 0 || speed > 0;
  });
}

/** Resolve or create every exercise the log mentions, once. */
function resolveExercises(
  rows: Array<Record<string, string>>,
  existing: ExistingRows,
  plan: ImportPlan,
): Map<string, string> {
  const byName = new Map<string, Array<Record<string, string>>>();
  for (const row of rows) {
    const name = text(row.Exercise);
    if (!name) continue;
    const key = name.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), row]);
  }

  const ids = new Map<string, string>();

  for (const [key, exerciseRows] of byName) {
    const name = text(exerciseRows[0].Exercise);
    const match = existing.exercises.find((candidate) => nameEquals(candidate.name, name));
    if (match) {
      ids.set(key, match.id);
      continue;
    }

    const isCardio = csvExerciseIsCardio(exerciseRows);
    const base = newRow();
    const exercise: Exercise = {
      ...base,
      name,
      type: isCardio ? "cardio" : "weight",
      // §10.2: no equipment and no muscles are recoverable from v1 CSV.
      equipment_id: null,
      muscle_group_ids: [],
      notes: "",
      plate_calc_enabled: false,
      bar_weight: 0,
      plate_mode: "per_side",
    } as Exercise;

    plan.exercises.push(exercise);
    ids.set(key, exercise.id);
    plan.report.needsReview.push(
      `"${name}" was created as ${isCardio ? "cardio" : "weight"} with no equipment or muscle groups — review it in the Exercise Library`,
    );
  }

  return ids;
}

/** Map the workout-log rows, grouped by `(Date, Workout Title)`. */
export function mapCsvWorkoutLog(
  rows: Array<Record<string, string>>,
  existing: ExistingRows,
  strategy: ImportStrategy,
  plan: ImportPlan,
): void {
  const collector = createCollector(existing, "v1-csv");
  // Share the plan's report so warnings accumulate in one place.
  collector.report = plan.report;

  const exerciseIds = resolveExercises(rows, existing, plan);

  const groups = new Map<string, Array<Record<string, string>>>();
  for (const row of rows) {
    const date = text(row.Date);
    const title = text(row["Workout Title"]);
    if (!date || !title) {
      plan.report.skipped.push(
        `Workout row skipped (missing date or title): ${JSON.stringify(row)}`,
      );
      continue;
    }
    const key = `${date}|${title.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  // §10.2 merge-mode dedupe: same local date and same title.
  const existingKeys = new Set(
    (existing.workouts ?? []).map(
      (workout) => `${localDayKey(workout.started_at)}|${workout.title.toLowerCase()}`,
    ),
  );

  for (const groupRows of groups.values()) {
    const dateIso = parseCsvDate(text(groupRows[0].Date));
    if (!dateIso) continue;

    const title = text(groupRows[0]["Workout Title"]);
    if (
      strategy === "merge" &&
      existingKeys.has(`${localDayKey(dateIso)}|${title.toLowerCase()}`)
    ) {
      continue;
    }

    const gymName = text(groupRows[0].Gym);
    const gym = gymName ? ensureGym(collector, existing, gymName) : null;

    const workoutBase = newRow();
    const workout: Workout = {
      ...workoutBase,
      title,
      status: "completed",
      // §10.2: 12:00 local on the date, and the duration is unknown.
      started_at: dateIso,
      ended_at: null,
      paused_at: null,
      paused_total_seconds: 0,
      duration_seconds: null,
      gym_id: gym?.id ?? null,
      gym_other: null,
      split_day_id: null,
      focus_label: focusLabelFromTitle(title) || "Custom",
      notes: "",
    } as Workout;
    plan.workouts.push(workout);

    // Exercise order follows first appearance within this workout.
    const order: string[] = [];
    const rowsByExercise = new Map<string, Array<Record<string, string>>>();
    for (const row of groupRows) {
      const key = text(row.Exercise).toLowerCase();
      if (!key) continue;
      if (!rowsByExercise.has(key)) {
        rowsByExercise.set(key, []);
        order.push(key);
      }
      (rowsByExercise.get(key) as Array<Record<string, string>>).push(row);
    }

    order.forEach((key, exerciseIndex) => {
      const exerciseRows = rowsByExercise.get(key) as Array<Record<string, string>>;
      const exerciseId = exerciseIds.get(key);
      if (!exerciseId) return;

      // §10.2: notes repeat on every set row, so take the first non-empty one.
      const notes =
        exerciseRows.map((row) => normalizeCsvNote(row.Notes)).find(Boolean) ?? "";

      const linkBase = newRow();
      const link: WorkoutExercise = {
        ...linkBase,
        workout_id: workout.id,
        exercise_id: exerciseId,
        position: exerciseIndex,
        notes,
      } as WorkoutExercise;
      plan.workoutExercises.push(link);

      for (const row of exerciseRows) {
        const setType = ensureSetType(collector, existing, "Working Set");
        const setBase = newRow();
        const set: WorkoutSet = {
          ...setBase,
          workout_exercise_id: link.id,
          // §10.2: `position = Set`.
          position: Number.parseInt(text(row.Set), 10) || 0,
          set_type_id: setType.id,
          weight: numberOrNull(row.Weight) ?? 0,
          reps: numberOrNull(row.Reps) ?? 0,
          duration_seconds: null,
          distance: numberOrNull(row.Distance),
          speed: numberOrNull(row.Speed),
          // §10.2: v1 CSV has no completed flag, so everything is assumed done.
          completed: true,
          completed_at: null,
          plate_config: null,
        } as WorkoutSet;
        plan.sets.push(set);
      }
    });
  }

  plan.gyms.push(...collector.gyms);
  plan.muscleGroups.push(...collector.muscleGroups);
  plan.equipment.push(...collector.equipment);
  plan.setTypes.push(...collector.setTypes);

  plan.report.warnings.push(
    "v1 CSV has no set type, completed flag, start time, duration, workout notes, split mapping or gym ids — these were defaulted.",
  );
}

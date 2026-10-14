/**
 * Single-workout detail for the overview and edit screens (§7.7).
 * Split from `repo.ts` so each file stays small.
 */
import type {
  ExerciseType,
  PlateMode,
  PrRecord,
  Workout,
  WorkoutSet,
} from "@/lib/db-types";
import { db } from "@/lib/db";
import { listLive, listLiveForKeys } from "@/lib/repo";

export interface WorkoutDetailExercise {
  linkId: string;
  exerciseId: string;
  name: string;
  /** §7.9: archived exercises are still resolvable, shown with a suffix. */
  isArchived: boolean;
  /** The library note on the exercise. */
  notes: string;
  /** The workout-specific note (`workout_exercises.notes`). */
  workoutNotes: string;
  muscleGroupIds: string[];
  sets: WorkoutSet[];
  /** PR records keyed by the set that created them (PR-12). */
  recordsBySetId: Map<string, PrRecord[]>;
  /** Plate-calculator settings, needed to edit sets on this screen. */
  plateCalcEnabled: boolean;
  barWeight: number;
  plateMode: PlateMode;
  /** Cardio exercises get the duration/distance row instead of weight/reps. */
  exerciseType: ExerciseType;
}

export interface WorkoutDetail {
  workout: Workout;
  gymName: string | null;
  exercises: WorkoutDetailExercise[];
  /** Every PR record created by this workout's sets. */
  records: PrRecord[];
}

/** Everything the overview and edit screens need for one workout. */
export async function loadWorkoutDetail(workoutId: string): Promise<WorkoutDetail | null> {
  const workout = await db.workouts.get(workoutId);
  if (!workout || workout.deleted_at !== null) return null;

  const [links, exercises, records, gyms] = await Promise.all([
    db.workout_exercises
      .where("workout_id")
      .equals(workoutId)
      .and((row) => row.deleted === 0)
      .toArray(),
    db.exercises.toArray(),
    db.pr_records.toArray(),
    listLive(db.gyms),
  ]);

  // One index seek per link (~2ms) rather than a scan of every set in the
  // database (~220ms at 4,500 sets, measured at 4× CPU throttle).
  const sets = await listLiveForKeys(
    db.sets,
    "workout_exercise_id",
    links.map((link) => link.id),
  );

  const setIds = new Set(sets.map((set) => set.id));
  const workoutRecords = records.filter((record) => setIds.has(record.set_id));

  const recordsBySetId = new Map<string, PrRecord[]>();
  for (const record of workoutRecords) {
    const list = recordsBySetId.get(record.set_id) ?? [];
    list.push(record);
    recordsBySetId.set(record.set_id, list);
  }

  const orderedLinks = [...links].sort((a, b) => a.position - b.position);

  return {
    workout,
    gymName: workout.gym_id
      ? (gyms.find((gym) => gym.id === workout.gym_id)?.name ?? null)
      : workout.gym_other,
    records: workoutRecords,
    exercises: orderedLinks.map((link) => {
      const exercise = exercises.find((item) => item.id === link.exercise_id);
      return {
        linkId: link.id,
        exerciseId: link.exercise_id,
        name: exercise?.name ?? "Unknown exercise",
        isArchived: Boolean(exercise && exercise.deleted_at !== null),
        notes: exercise?.notes ?? "",
        workoutNotes: link.notes,
        muscleGroupIds: exercise?.muscle_group_ids ?? [],
        sets: sets
          .filter((set) => set.workout_exercise_id === link.id)
          .sort((a, b) => a.position - b.position),
        recordsBySetId,
        plateCalcEnabled: exercise?.plate_calc_enabled ?? false,
        barWeight: exercise?.bar_weight ?? 45,
        plateMode: exercise?.plate_mode ?? "per_side",
        exerciseType: exercise?.type ?? "weight",
      };
    }),
  };
}

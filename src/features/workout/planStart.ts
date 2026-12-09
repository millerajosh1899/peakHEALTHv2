/**
 * Planner P4.4: turn a plan into a normal workout.
 *
 * A planned set is an ordinary `sets` row that starts `completed: false` and
 * carries the plan's rep range. Every consumer (PRs, analytics, volume, totals,
 * the coach's server tools) already ignores uncompleted sets, so a planned set
 * cannot count until the athlete ticks it off.
 *
 * This is the only place that creates a workout from a plan, and it goes through
 * `repo.ts` / `sets-repo.ts` primitives (AD-4) rather than a parallel write path.
 */
import type { Workout, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import { db } from "@/lib/db";
import { newId } from "@/lib/ids";
import { listLive, putRow } from "@/lib/repo";
import { newRow } from "@/lib/row";
import { workingSetTypeId } from "./logic/prefill";
import { startWorkout } from "./repo";

const LINKS = "workout_exercises";
const SETS = "sets";

/** One planned set: the target the preview shows, already in stored lbs. */
export interface PlannedSetInput {
  weight: number;
  /** The plan's rep minimum; the athlete edits the actual. */
  reps: number;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
}

/** One exercise of the plan, with the block it belongs to. */
export interface PlannedExerciseInput {
  exerciseId: string;
  /**
   * Members of the same superset share this key; `null` means a standalone
   * exercise. The key is turned into a real `superset_id` here.
   */
  supersetKey: string | null;
  sets: PlannedSetInput[];
}

export interface StartPlannedWorkoutInput {
  planId: string;
  /** Shown as the workout's focus and in its title. */
  title: string;
  gymId: string | null;
  gymOther: string | null;
  splitDayId: string | null;
  exercises: PlannedExerciseInput[];
}

/**
 * Create the workout, its exercises and their planned sets.
 *
 * Throws when a workout is already active (the caller shows that message), and
 * is a no-op per exercise when the plan gives it no sets.
 */
export async function startWorkoutFromPlan(
  input: StartPlannedWorkoutInput,
): Promise<Workout> {
  const workout = await startWorkout({
    focusLabel: input.title,
    gymId: input.gymId,
    gymOther: input.gymOther,
    splitDayId: input.splitDayId,
    planId: input.planId,
  });

  const setTypes = await listLive(db.set_types);
  const setTypeId = workingSetTypeId(setTypes);

  // One id per superset block, so every member shares it and they stay consecutive.
  const supersetIds = new Map<string, string>();
  for (const exercise of input.exercises) {
    if (exercise.supersetKey && !supersetIds.has(exercise.supersetKey)) {
      supersetIds.set(exercise.supersetKey, newId());
    }
  }

  const links: WorkoutExercise[] = [];
  const sets: WorkoutSet[] = [];

  input.exercises.forEach((exercise) => {
    if (exercise.sets.length === 0) return;

    const link = {
      ...newRow(),
      workout_id: workout.id,
      exercise_id: exercise.exerciseId,
      position: links.length,
      superset_id: exercise.supersetKey
        ? (supersetIds.get(exercise.supersetKey) ?? null)
        : null,
      notes: "",
    } as WorkoutExercise;

    links.push(link);

    exercise.sets.forEach((set, index) => {
      sets.push({
        ...newRow(),
        workout_exercise_id: link.id,
        position: index,
        set_type_id: setTypeId,
        weight: set.weight,
        reps: set.reps,
        duration_seconds: null,
        distance: null,
        speed: null,
        completed: false,
        completed_at: null,
        plate_config: null,
        target_reps_min: set.targetRepsMin,
        target_reps_max: set.targetRepsMax,
      } as WorkoutSet);
    });
  });

  await db.transaction("rw", db.workout_exercises, db.sets, db.outbox, db.meta, async () => {
    for (const link of links) await putRow(db.workout_exercises, LINKS, link);
    for (const set of sets) await putRow(db.sets, SETS, set);
  });

  return workout;
}

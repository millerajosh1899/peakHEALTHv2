/**
 * Planner P4.4: a plan in the shape `startWorkoutFromPlan` takes.
 *
 * Pure: no React, no database. Weights become the app's stored unit (lbs) here,
 * so every row created from a plan is in the same unit as the rest of the app.
 */
import type { Plan } from "@/lib/sync/apiTypes";
import type { PlannedExerciseInput } from "@/features/workout";
import { planWeightToLbs } from "./format";
import { MAX_SETS, MIN_SETS } from "./planEdit";

/** The title the workout takes: the plan's, or its focus summary. */
export function plannedWorkoutTitle(plan: Plan): string {
  return plan.title.trim() || plan.focusSummary.trim() || "Planned workout";
}

/**
 * One entry per plan exercise, with the block's superset key.
 *
 * A superset of one exercise is not a superset, so it becomes standalone. A
 * plan exercise with no sets is dropped: it would create an empty card.
 */
export function toPlannedWorkout(plan: Plan): {
  title: string;
  exercises: PlannedExerciseInput[];
  skipped: string[];
} {
  const exercises: PlannedExerciseInput[] = [];
  const skipped: string[] = [];

  plan.blocks.forEach((block, blockIndex) => {
    // Drop exercises with no sets first: a superset of one is not a superset.
    const usable = block.exercises.filter((exercise) => {
      if (Number.isFinite(exercise.sets) && exercise.sets >= MIN_SETS) return true;
      skipped.push(exercise.exerciseName);
      return false;
    });

    const supersetKey =
      block.kind === "superset" && usable.length > 1 ? `block-${blockIndex}` : null;

    for (const exercise of usable) {
      const count = Math.min(MAX_SETS, Math.max(MIN_SETS, Math.round(exercise.sets)));
      const weight = planWeightToLbs(exercise.weight, exercise.weightUnit) ?? 0;
      const repMin = Math.max(1, Math.round(exercise.repMin));
      const repMax = Math.max(repMin, Math.round(exercise.repMax));

      exercises.push({
        exerciseId: exercise.exerciseId,
        supersetKey,
        sets: Array.from({ length: count }, () => ({
          weight,
          reps: repMin,
          targetRepsMin: repMin,
          targetRepsMax: repMax,
        })),
      });
    }
  });

  return { title: plannedWorkoutTitle(plan), exercises, skipped };
}

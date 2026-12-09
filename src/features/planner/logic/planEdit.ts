/**
 * Planner P4.3: the preview's edits. Pure: every function returns a new `Plan`.
 *
 * The API sets the numbers; these functions change only what the athlete
 * changes in the preview: remove an exercise, swap one, or step its sets and
 * weight. Rep ranges are never recalculated here.
 */
import type { Plan, PlanExercise } from "@/lib/sync/apiTypes";

/** Sets stay inside a range the live workout screen can show. */
export const MIN_SETS = 1;
export const MAX_SETS = 12;

function withBlock(
  plan: Plan,
  blockIndex: number,
  update: (exercises: PlanExercise[]) => PlanExercise[],
): Plan {
  return {
    ...plan,
    blocks: plan.blocks.map((block, index) =>
      index === blockIndex ? { ...block, exercises: update(block.exercises) } : block,
    ),
  };
}

/** Remove one exercise; a block left with no exercises disappears. */
export function removeExercise(
  plan: Plan,
  blockIndex: number,
  exerciseIndex: number,
): Plan {
  const next = withBlock(plan, blockIndex, (exercises) =>
    exercises.filter((_, index) => index !== exerciseIndex),
  );
  return {
    ...next,
    blocks: next.blocks.filter((block) => block.exercises.length > 0),
  };
}

/**
 * Swap an exercise for another one.
 *
 * The new numbers come from `POST /api/v1/coach/plan/load` when it answers; the
 * caller passes whatever it has. Details about the old exercise (why, last
 * performance, estimate) are cleared because they no longer describe this row.
 */
export function replaceExercise(
  plan: Plan,
  blockIndex: number,
  exerciseIndex: number,
  replacement: Partial<PlanExercise> & Pick<PlanExercise, "exerciseId" | "exerciseName">,
): Plan {
  return withBlock(plan, blockIndex, (exercises) =>
    exercises.map((exercise, index) => {
      if (index !== exerciseIndex) return exercise;
      return {
        ...exercise,
        sets: replacement.sets ?? exercise.sets,
        repMin: replacement.repMin ?? exercise.repMin,
        repMax: replacement.repMax ?? exercise.repMax,
        weight: replacement.weight === undefined ? exercise.weight : replacement.weight,
        weightUnit: replacement.weightUnit ?? exercise.weightUnit,
        loadSource: replacement.loadSource ?? "athlete_choice",
        loadReason: replacement.loadReason ?? "",
        exerciseId: replacement.exerciseId,
        exerciseName: replacement.exerciseName,
        why: replacement.why ?? "",
        lastPerformance: replacement.lastPerformance ?? null,
        e1rmEstimate: replacement.e1rmEstimate ?? null,
      };
    }),
  );
}

/** Step the number of sets, clamped to a usable range. */
export function changeSets(
  plan: Plan,
  blockIndex: number,
  exerciseIndex: number,
  delta: number,
): Plan {
  return withBlock(plan, blockIndex, (exercises) =>
    exercises.map((exercise, index) =>
      index === exerciseIndex
        ? {
            ...exercise,
            sets: Math.min(MAX_SETS, Math.max(MIN_SETS, exercise.sets + delta)),
          }
        : exercise,
    ),
  );
}

/**
 * Step the weight in the athlete's display unit.
 *
 * A plan with no weight ("Pick weight") starts at one step, so the first tap
 * gives the athlete a number to adjust rather than leaving a blank field.
 */
export function changeWeight(
  plan: Plan,
  blockIndex: number,
  exerciseIndex: number,
  delta: number,
  step: number,
): Plan {
  return withBlock(plan, blockIndex, (exercises) =>
    exercises.map((exercise, index) => {
      if (index !== exerciseIndex) return exercise;
      const current = exercise.weight ?? 0;
      const next = Math.max(0, Math.round((current + delta * step) * 100) / 100);
      return {
        ...exercise,
        weight: next,
        weightUnit: plan.blocks[blockIndex]?.exercises[index]?.weightUnit ?? "lb",
        loadSource: "athlete_choice",
      };
    }),
  );
}

/** Total sets in the plan, for the preview footer. */
export function totalPlannedSets(plan: Plan): number {
  return plan.blocks.reduce(
    (sum, block) => sum + block.exercises.reduce((count, exercise) => count + exercise.sets, 0),
    0,
  );
}

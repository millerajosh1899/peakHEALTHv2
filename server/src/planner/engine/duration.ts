import { PLANNER_CONFIG } from "../config.ts";
import type { PlanRole } from "../vocab.ts";

/**
 * The one duration formula:
 *
 *   workSeconds(set) = max(minWorkSecondsPerSet, midpointReps * secondsPerRep)
 *
 *   single block:   work = sets * workSeconds(set)
 *                   rest = max(0, sets - 1) * restSeconds[role]
 *   superset block: rounds = max(setsA, setsB)
 *                   work = rounds * (workSeconds(A) + workSeconds(B))
 *                   rest = max(0, rounds - 1) * restSeconds.supersetPair
 *
 *   totalSeconds = overhead
 *                + ramp (before the first primary)
 *                + sum(block work + block rest)
 *                + transitions between blocks
 *                + final rest after the last set
 *
 * Tests and the validator both call this function, so they always agree.
 */

export interface DurationExerciseInput {
  role: PlanRole;
  sets: number;
  repMin: number;
  repMax: number;
}

export interface DurationBlockInput {
  kind: "single" | "superset";
  exercises: readonly DurationExerciseInput[];
}

export interface DurationEstimate {
  totalSeconds: number;
  totalMinutes: number;
  blockSeconds: number[];
  blockMinutes: number[];
}

function workSeconds(exercise: DurationExerciseInput): number {
  const midpointReps = (exercise.repMin + exercise.repMax) / 2;
  return Math.max(
    PLANNER_CONFIG.minWorkSecondsPerSet,
    midpointReps * PLANNER_CONFIG.secondsPerRep,
  );
}

export function estimateDuration(blocks: readonly DurationBlockInput[]): DurationEstimate {
  const blockSeconds: number[] = [];
  let workAndRest = 0;
  let hasPrimary = false;
  let lastRole: PlanRole | null = null;

  for (const block of blocks) {
    let seconds = 0;
    if (block.exercises.length > 0) {
      if (block.kind === "superset") {
        const rounds = Math.max(...block.exercises.map((exercise) => exercise.sets));
        const work =
          rounds *
          block.exercises.reduce((sum, exercise) => sum + workSeconds(exercise), 0);
        const rest =
          Math.max(0, rounds - 1) * PLANNER_CONFIG.restSeconds.supersetPair;
        seconds = work + rest;
      } else {
        for (const exercise of block.exercises) {
          const work = exercise.sets * workSeconds(exercise);
          const rest =
            Math.max(0, exercise.sets - 1) * PLANNER_CONFIG.restSeconds[exercise.role];
          seconds += work + rest;
        }
      }
      for (const exercise of block.exercises) {
        if (exercise.role === "primary") hasPrimary = true;
      }
      lastRole = block.exercises[block.exercises.length - 1]?.role ?? lastRole;
    }
    blockSeconds.push(seconds);
    workAndRest += seconds;
  }

  const overhead = PLANNER_CONFIG.sessionOverheadMin * 60;
  const ramp = hasPrimary
    ? PLANNER_CONFIG.rampSetsForFirstPrimary * PLANNER_CONFIG.rampSetSeconds
    : 0;
  const transitions = Math.max(0, blocks.length - 1) * PLANNER_CONFIG.transitionSeconds;
  const finalRest = lastRole ? PLANNER_CONFIG.restSeconds[lastRole] : 0;
  const totalSeconds = overhead + ramp + workAndRest + transitions + finalRest;

  return {
    totalSeconds,
    totalMinutes: totalSeconds / 60,
    blockSeconds,
    blockMinutes: blockSeconds.map((value) => value / 60),
  };
}

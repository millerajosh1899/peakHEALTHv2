/**
 * Every tunable of the planning engine, in one frozen object.
 * Values follow docs/v3/PLANNER_BRIEF.md v1.3 exactly.
 */
export const PLANNER_CONFIG = {
  minMinutes: 15,
  maxMinutes: 120,
  sessionOverheadMin: 5,
  rampSetsForFirstPrimary: 3,
  rampSetSeconds: 60,
  secondsPerRep: 4,
  minWorkSecondsPerSet: 25,
  restSeconds: { primary: 150, accessory: 90, isolation: 60, supersetPair: 90 },
  transitionSeconds: 60,
  repRanges: { primary: [5, 8], accessory: [8, 12], isolation: [10, 15] },
  setBounds: { primary: [2, 5], accessory: [2, 4], isolation: [2, 4] },
  defaultSets: { primary: 4, accessory: 3, isolation: 3 },
  energyAdjust: { low: -1, normal: 0, high: 0 },
  gapDays: { deload1: 21, deload2: 60 },
  gapLoadFactor: { deload1: 0.9, deload2: 0.8 },
  increments: {
    lb: { barbell: 5, dumbbell: 5, kettlebell: 9, machine: 5, cable: 5, other: 5 },
    kg: { barbell: 2.5, dumbbell: 2, kettlebell: 4, machine: 2.5, cable: 2.5, other: 2.5 },
  },
  lookbackDays: { recency: 120, balanceShort: 7, balanceLong: 28, habits: 56, loads: 90 },
  neglectedWindowDays: [21, 120],
  maxExercises: 8,
  timeTolerance: 1.1,
} as const;

export type PlannerConfig = typeof PLANNER_CONFIG;

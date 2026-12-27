import type {
  Equipment,
  LoadSource,
  MovementPattern,
  PlanEnergy,
  PlanFocus,
  PlanRole,
} from "./vocab.ts";

export type { Equipment, LoadSource, MovementPattern, PlanEnergy, PlanFocus, PlanRole };

/** Shared planner types. Field names match `src/lib/sync/apiTypes.ts`. */

export interface PlanRequest {
  minutes: number;
  focus: PlanFocus;
  energy: PlanEnergy;
  avoid: string[];
  note?: string;
}

export interface PlanExercise {
  exerciseId: string;
  exerciseName: string;
  role: PlanRole;
  sets: number;
  repMin: number;
  repMax: number;
  weight: number | null;
  weightUnit: "lb" | "kg";
  loadSource: LoadSource;
  loadReason: string;
  why: string;
  lastPerformance: { date: string; summary: string } | null;
  e1rmEstimate: number | null;
}

export interface PlanBlock {
  kind: "single" | "superset";
  restSeconds: number;
  estimatedMinutes: number;
  exercises: PlanExercise[];
}

export interface Plan {
  id: string;
  createdAt: string;
  source: "ai" | "engine";
  title: string;
  focusSummary: string;
  rationale: string;
  nextStep: string;
  estimatedMinutes: number;
  request: PlanRequest;
  blocks: PlanBlock[];
}

export interface ExerciseTags {
  movementPattern: MovementPattern;
  primaryMuscles: string[];
  equipment: Equipment;
  isCompound: boolean;
  isUnilateral: boolean;
  tagSource: "default" | "unknown";
}

export interface HistorySet {
  weight: number;
  reps: number;
  completed: boolean;
  setTypeName?: string | null;
  countsForPrs?: boolean | null;
}

export interface HistoryExercise {
  exerciseId: string;
  sets: HistorySet[];
}

export interface HistorySession {
  workoutId: string;
  /** ISO timestamp of the workout start. */
  date: string;
  durationMinutes: number | null;
  exercises: HistoryExercise[];
}

export interface CatalogExercise {
  exerciseId: string;
  name: string;
  movementPattern: MovementPattern;
  primaryMuscles: string[];
  equipment: Equipment;
  isCompound: boolean;
  isUnilateral: boolean;
  tagSource: "default" | "unknown";
  daysSinceLast: number | null;
  sessionsLast56d: number;
}

export interface RecencyRow {
  exerciseId: string;
  daysSinceLast: number | null;
  sessionsLast56d: number;
  lastDate: string | null;
}

export type RecencyMap = Record<string, RecencyRow>;

export interface BalancePatternRow {
  pattern: MovementPattern;
  sets7: number;
  sets28: number;
  sets120: number;
  share28: number;
  share120: number;
  underTrained: boolean;
}

export interface BalanceResult {
  patterns: BalancePatternRow[];
  muscles: Record<string, { sets7: number; sets28: number; sets120: number }>;
  underTrained: MovementPattern[];
  totalSets7: number;
  totalSets28: number;
  totalSets120: number;
}

export interface HabitsResult {
  weekdayCounts: Record<number, number>;
  usualWeekdays: number[];
  medianSessionMinutes: number | null;
  medianExercisesPerSession: number | null;
  pairings: Array<{ exerciseA: string; exerciseB: string; count: number }>;
  usualFirstByPattern: Partial<Record<MovementPattern, string>>;
}

export interface PlanningContext {
  athlete: { displayName: string; weightUnit: "lb" | "kg"; today: string };
  request: PlanRequest;
  catalog: CatalogExercise[];
  balance: BalanceResult;
  habits: HabitsResult;
  neglected: string[];
  timeBudget: {
    minutes: number;
    maxMinutes: number;
    config: {
      restSeconds: Readonly<Record<string, number>>;
      secondsPerRep: number;
    };
  };
  /** Full session history for load math. Never sent to the AI workflow. */
  history?: HistorySession[];
}

export interface LoadSuggestion {
  exerciseId: string;
  exerciseName?: string;
  sets: number;
  repMin: number;
  repMax: number;
  weight: number | null;
  weightUnit: "lb" | "kg";
  loadSource: LoadSource;
  loadReason: string;
  lastPerformance: { date: string; summary: string } | null;
  e1rmEstimate: number | null;
}

export interface AiPlanDraftExercise {
  exercise_id: string;
  role: PlanRole;
  sets: number;
  why: string;
}

export interface AiPlanDraftBlock {
  kind: "single" | "superset";
  exercises: AiPlanDraftExercise[];
}

export interface AiPlanDraft {
  title: string;
  focus_summary: string;
  rationale: string;
  blocks: AiPlanDraftBlock[];
  next_step: string;
}

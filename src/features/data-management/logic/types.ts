/**
 * Import/export plan types (§10).
 *
 * The mappers are **pure**: they take raw parsed input plus a snapshot of what is
 * already in the database, and return a *plan* — the exact rows to write, plus a
 * report. Nothing here touches Dexie, which is what makes "both sample files
 * import with zero errors" a unit test rather than a manual check.
 */
import type {
  BodyWeight,
  Equipment,
  Exercise,
  Gym,
  MuscleGroup,
  Plate,
  Profile,
  SetType,
  Split,
  SplitDay,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
export type ImportFormat = "v1-json" | "v1-csv" | "v2-json" | "v2-csv";

export type ImportStrategy = "merge" | "replace";

/** Counts shown in the dry-run preview. */
export interface ImportCounts {
  gyms: number;
  muscleGroups: number;
  equipment: number;
  setTypes: number;
  plates: number;
  exercises: number;
  splits: number;
  splitDays: number;
  workouts: number;
  workoutExercises: number;
  sets: number;
  bodyWeights: number;
}

/** Everything the dry-run preview and the downloadable report show. */
export interface ImportReport {
  format: ImportFormat;
  counts: ImportCounts;
  /** Notable things the user should know about, e.g. dropped fields. */
  warnings: string[];
  /** Fields present in the source that have no home in v2. */
  dropped: string[];
  /** Imported rows that were guessed and deserve a look. */
  needsReview: string[];
  /** Durations outside the plausible 5 min – 4 h window (§10.1). */
  flaggedDurations: string[];
  /** Rows skipped because they failed validation. */
  skipped: string[];
  /** Duplicate exercise names that were merged or suffixed. */
  duplicateExercises: string[];
}

export function emptyCounts(): ImportCounts {
  return {
    gyms: 0,
    muscleGroups: 0,
    equipment: 0,
    setTypes: 0,
    plates: 0,
    exercises: 0,
    splits: 0,
    splitDays: 0,
    workouts: 0,
    workoutExercises: 0,
    sets: 0,
    bodyWeights: 0,
  };
}

export function emptyReport(format: ImportFormat): ImportReport {
  return {
    format,
    counts: emptyCounts(),
    warnings: [],
    dropped: [],
    needsReview: [],
    flaggedDurations: [],
    skipped: [],
    duplicateExercises: [],
  };
}

/** What is already stored, so re-imports match instead of duplicating. */
export interface ExistingRows {
  gyms: Gym[];
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  setTypes: SetType[];
  plates: Plate[];
  exercises: Exercise[];
  /** Used for merge-mode dedupe of v1 CSV rows (§10.2). */
  workouts?: Workout[];
  bodyWeights?: BodyWeight[];
}

/** The rows a plan will write, grouped by table. */
export interface ImportPlan {
  format: ImportFormat;
  profile?: Partial<Profile>;
  gyms: Gym[];
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  setTypes: SetType[];
  plates: Plate[];
  exercises: Exercise[];
  splits: Split[];
  splitDays: SplitDay[];
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
  bodyWeights: BodyWeight[];
  /** Set when the source contained an unfinished workout (§10.1). */
  activeWorkoutId: string | null;
  report: ImportReport;
}

export function emptyPlan(format: ImportFormat): ImportPlan {
  return {
    format,
    gyms: [],
    muscleGroups: [],
    equipment: [],
    setTypes: [],
    plates: [],
    exercises: [],
    splits: [],
    splitDays: [],
    workouts: [],
    workoutExercises: [],
    sets: [],
    bodyWeights: [],
    activeWorkoutId: null,
    report: emptyReport(format),
  };
}

/** Total rows a plan will write, for the preview's headline number. */
export function planRowCount(plan: ImportPlan): number {
  return Object.values(plan.report.counts).reduce((total, value) => total + value, 0);
}

/** An empty database snapshot, for a first import or for tests. */
export function emptyExisting(): ExistingRows {
  return {
    gyms: [],
    muscleGroups: [],
    equipment: [],
    setTypes: [],
    plates: [],
    exercises: [],
    workouts: [],
    bodyWeights: [],
  };
}

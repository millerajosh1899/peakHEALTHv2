import type { Pool } from "pg";
import { PLANNER_CONFIG } from "./config.ts";
import { resolveTags } from "./defaultTags.ts";
import { computeBalance } from "./engine/balance.ts";
import { computeHabits } from "./engine/habits.ts";
import { computeRecency } from "./engine/recency.ts";
import type {
  BalanceResult,
  CatalogExercise,
  ExerciseTags,
  HabitsResult,
  HistorySession,
  PlanningContext,
  PlanRequest,
  RecencyMap,
} from "./types.ts";
import { avoidMatchesExercise, focusMatchesExercise } from "./vocab.ts";

export interface PlannerExerciseRow {
  exerciseId: string;
  name: string;
  equipmentId: string | null;
}

export interface PlannerData {
  displayName: string;
  weightUnit: "lb" | "kg";
  exercises: PlannerExerciseRow[];
  tags: Record<string, ExerciseTags>;
  history: HistorySession[];
  recency: RecencyMap;
  balance: BalanceResult;
  habits: HabitsResult;
}

interface ProfileRow {
  weight_unit: string | null;
}

interface UserRow {
  display_name: string;
}

interface ExerciseRow {
  id: string;
  name: string;
  equipment_id: string | null;
}

interface EquipmentRow {
  id: string;
  name: string;
}

interface HistoryRow {
  workout_id: string;
  started_at: Date | string;
  ended_at: Date | string | null;
  duration_seconds: number | string | null;
  exercise_id: string;
  weight: number | string | null;
  reps: number | string | null;
  completed: boolean;
  set_type_name: string | null;
  counts_for_prs: boolean | null;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function loadHistory(pool: Pool, userId: string): Promise<HistorySession[]> {
  const { rows } = await pool.query<HistoryRow>(
    `SELECT w.id AS workout_id, w.started_at, w.ended_at, w.duration_seconds,
            we.exercise_id, s.weight, s.reps, s.completed,
            st.name AS set_type_name, st.counts_for_prs
       FROM workouts w
       JOIN workout_exercises we ON we.workout_id = w.id AND we.user_id = w.user_id
       JOIN sets s ON s.workout_exercise_id = we.id AND s.user_id = we.user_id
       LEFT JOIN set_types st ON st.id = s.set_type_id AND st.user_id = s.user_id
      WHERE w.user_id = $1
        AND w.deleted_at IS NULL AND w.status = 'completed'
        AND we.deleted_at IS NULL AND s.deleted_at IS NULL
        AND s.completed = TRUE
      ORDER BY w.started_at DESC, we.position ASC, s.position ASC`,
    [userId],
  );

  const sessions: HistorySession[] = [];
  const sessionByWorkout = new Map<string, HistorySession>();
  const exerciseLists = new Map<string, Map<string, HistorySession["exercises"][number]>>();

  for (const row of rows) {
    let session = sessionByWorkout.get(row.workout_id);
    if (!session) {
      const startedAt = new Date(row.started_at);
      const endedAt = row.ended_at === null ? null : new Date(row.ended_at);
      let durationMinutes: number | null = null;
      if (row.duration_seconds !== null && row.duration_seconds !== undefined) {
        durationMinutes = Number(row.duration_seconds) / 60;
      } else if (endedAt) {
        durationMinutes = (endedAt.getTime() - startedAt.getTime()) / 60000;
      }
      session = {
        workoutId: row.workout_id,
        date: toIso(row.started_at),
        durationMinutes,
        exercises: [],
      };
      sessionByWorkout.set(row.workout_id, session);
      exerciseLists.set(row.workout_id, new Map());
      sessions.push(session);
    }

    const exerciseMap = exerciseLists.get(row.workout_id);
    if (!exerciseMap) continue;
    let exercise = exerciseMap.get(row.exercise_id);
    if (!exercise) {
      exercise = { exerciseId: row.exercise_id, sets: [] };
      exerciseMap.set(row.exercise_id, exercise);
      session.exercises.push(exercise);
    }
    exercise.sets.push({
      weight: Number(row.weight ?? 0),
      reps: Number(row.reps ?? 0),
      completed: Boolean(row.completed),
      setTypeName: row.set_type_name,
      countsForPrs: row.counts_for_prs,
    });
  }

  return sessions;
}

/**
 * Load every DB fact the planner needs, through one pool (the API pool for
 * REST, or the read-only coach pool for MCP tools).
 */
export async function loadPlannerData(
  pool: Pool,
  userId: string,
  today: string,
): Promise<PlannerData> {
  const [userResult, profileResult, exerciseResult, equipmentResult] = await Promise.all([
    pool.query<UserRow>("SELECT display_name FROM users WHERE id = $1", [userId]),
    pool.query<ProfileRow>(
      `SELECT weight_unit FROM profiles
        WHERE user_id = $1 AND deleted_at IS NULL
        ORDER BY updated_at DESC LIMIT 1`,
      [userId],
    ),
    pool.query<ExerciseRow>(
      `SELECT id, name, equipment_id FROM exercises
        WHERE user_id = $1 AND deleted_at IS NULL
        ORDER BY name, id`,
      [userId],
    ),
    pool.query<EquipmentRow>(
      `SELECT id, name FROM equipment
        WHERE user_id = $1 AND deleted_at IS NULL`,
      [userId],
    ),
  ]);

  const displayName = userResult.rows[0]?.display_name ?? "Athlete";
  const weightUnit: "lb" | "kg" =
    profileResult.rows[0]?.weight_unit === "kg" ? "kg" : "lb";

  const equipmentNames = new Map<string, string>();
  for (const row of equipmentResult.rows) equipmentNames.set(row.id, row.name);

  const exercises: PlannerExerciseRow[] = exerciseResult.rows.map((row) => ({
    exerciseId: row.id,
    name: row.name,
    equipmentId: row.equipment_id,
  }));

  const tags: Record<string, ExerciseTags> = {};
  for (const exercise of exercises) {
    const equipmentName = exercise.equipmentId ? equipmentNames.get(exercise.equipmentId) : null;
    tags[exercise.exerciseId] = resolveTags(exercise.name, equipmentName ?? null);
  }

  const history = await loadHistory(pool, userId);
  const recency = computeRecency(history, tags, today);
  const balance = computeBalance(history, tags, today);
  const habits = computeHabits(history, today, tags);

  return { displayName, weightUnit, exercises, tags, history, recency, balance, habits };
}

/** Build the PlanningContext from already loaded data (used by tests too). */
export function assemblePlanningContext(
  data: PlannerData,
  request: PlanRequest,
  today: string,
): PlanningContext {
  const focus = request.focus === "auto" ? "full_body" : request.focus;
  const catalog: CatalogExercise[] = [];
  const neglected: string[] = [];

  for (const exercise of data.exercises) {
    const tag = data.tags[exercise.exerciseId];
    if (!tag) continue;
    const row = data.recency[exercise.exerciseId];
    const daysSinceLast = row?.daysSinceLast ?? null;
    if (daysSinceLast !== null && daysSinceLast >= 21 && daysSinceLast <= 120) {
      neglected.push(exercise.exerciseId);
    }

    if (avoidMatchesExercise(request.avoid, exercise.exerciseId, tag)) continue;
    const recentHistory = daysSinceLast !== null && daysSinceLast <= 120;
    const taggedInFocus = tag.tagSource !== "unknown" && focusMatchesExercise(focus, tag);
    if (!recentHistory && !taggedInFocus) continue;

    catalog.push({
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      movementPattern: tag.movementPattern,
      primaryMuscles: [...tag.primaryMuscles],
      equipment: tag.equipment,
      isCompound: tag.isCompound,
      isUnilateral: tag.isUnilateral,
      tagSource: tag.tagSource,
      daysSinceLast,
      sessionsLast56d: row?.sessionsLast56d ?? 0,
    });
  }

  catalog.sort(
    (a, b) => a.name.localeCompare(b.name) || a.exerciseId.localeCompare(b.exerciseId),
  );

  return {
    athlete: { displayName: data.displayName, weightUnit: data.weightUnit, today },
    request,
    catalog,
    balance: data.balance,
    habits: data.habits,
    neglected,
    timeBudget: {
      minutes: request.minutes,
      maxMinutes: request.minutes,
      config: {
        restSeconds: { ...PLANNER_CONFIG.restSeconds },
        secondsPerRep: PLANNER_CONFIG.secondsPerRep,
      },
    },
    history: data.history,
  };
}

export async function buildPlanningContext(
  pool: Pool,
  userId: string,
  request: PlanRequest,
  today: string,
): Promise<PlanningContext> {
  const data = await loadPlannerData(pool, userId, today);
  return assemblePlanningContext(data, request, today);
}

export async function countCompletedWorkouts(pool: Pool, userId: string): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
       FROM workouts
      WHERE user_id = $1 AND deleted_at IS NULL AND status = 'completed'`,
    [userId],
  );
  return Number(rows[0]?.count ?? 0);
}

import type { Pool } from "pg";
import { ToolInputError } from "./tool-error.ts";
import {
  estimateDurationTool,
  getExerciseCatalogTool,
  getExerciseHistoryTool,
  getExerciseRecencyTool,
  getHabitsTool,
  getLoadSuggestionsTool,
  getTrainingBalanceTool,
} from "./planner/mcpTools.ts";

export { ToolInputError };

/**
 * The coach's read-only tools.
 *
 * Every query runs on the `ph_coach_ro` connection and is filtered to the
 * `user_id` resolved from the supplied `session_token`; a tool can never see
 * another athlete's rows. Soft-deleted rows are always excluded.
 */

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

const sessionTokenProperty = {
  type: "string",
  description:
    "The athlete's peakHEALTH session token (the Bearer token the app signed in with). Identifies whose data to read.",
} as const;

function schema(
  properties: Record<string, unknown>,
  required: readonly string[] = [],
): Record<string, unknown> {
  return {
    type: "object",
    properties: { session_token: sessionTokenProperty, ...properties },
    required: ["session_token", ...required],
    additionalProperties: false,
  };
}

const PLANNER_TOOL_NOTE =
  "Numbers returned here are authoritative. The final plan's weights and reps are filled in by the server; use these values only to explain your choices.";

export const TOOLS: readonly ToolDefinition[] = [
  {
    name: "get_athlete_context",
    description:
      "The athlete's profile, active split with its days, weight unit, and recent training stats (workouts, sets, volume, latest body weight). Start here.",
    inputSchema: schema({}),
  },
  {
    name: "get_recent_workouts",
    description:
      "Recent workouts, newest first, with each exercise and its sets (weight, reps, completion).",
    inputSchema: schema({
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 50,
        description: "How many workouts to return (default 10).",
      },
    }),
  },
  {
    name: "get_exercise_history",
    description: `${PLANNER_TOOL_NOTE} One exercise's recent sessions. Coach form: pass "exercise" (name or id) and optional "limit". Planner form: pass "exercise_id" and optional "days", and read date plus sets x reps @ weight.`,
    inputSchema: schema({
      exercise: {
        type: "string",
        description: "Coach form: exercise name (case-insensitive) or exercise id.",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 50,
        description: "Coach form: how many recent sessions to return (default 20).",
      },
      exercise_id: {
        type: "string",
        description: "Planner form: the exercise id from the catalog.",
      },
      days: {
        type: "integer",
        minimum: 1,
        maximum: 120,
        description: "Planner form: how far back to look in days (default 60, max 120).",
      },
    }),
  },
  {
    name: "get_personal_records",
    description:
      "Per exercise: heaviest weight lifted, best estimated 1RM and the highest volume in a single session.",
    inputSchema: schema({
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 200,
        description: "Maximum number of exercises to return (default 50).",
      },
    }),
  },
  {
    name: "get_body_weights",
    description:
      "Body-weight entries over a date range, with first, last and change.",
    inputSchema: schema({
      from: { type: "string", description: "Start date, ISO (YYYY-MM-DD)." },
      to: { type: "string", description: "End date, ISO (YYYY-MM-DD)." },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 1000,
        description: "Maximum entries (default 200).",
      },
    }),
  },
  {
    name: "get_splits",
    description: "All training splits and their days, with muscle-group names.",
    inputSchema: schema({}),
  },
  {
    name: "get_exercise_catalog",
    description: `${PLANNER_TOOL_NOTE} The athlete's own exercises with movement pattern, primary muscles, equipment, days since last done and sessions in the last 56 days.`,
    inputSchema: schema({
      focus: {
        type: "string",
        enum: ["auto", "upper", "lower", "push", "pull", "legs", "full_body"],
        description: "Optional focus filter (default auto = all exercises with relevant history).",
      },
    }),
  },
  {
    name: "get_exercise_recency",
    description: `${PLANNER_TOOL_NOTE} When each exercise was last done and how many sessions in the last 56 days included it.`,
    inputSchema: schema({
      exercise_ids: {
        type: "array",
        items: { type: "string" },
        description: "Optional list of exercise ids to filter to (default all).",
      },
    }),
  },
  {
    name: "get_training_balance",
    description: `${PLANNER_TOOL_NOTE} Working-set counts per movement pattern and primary muscle for 7, 28 and 120 days, plus under-trained patterns.`,
    inputSchema: schema({}),
  },
  {
    name: "get_habits",
    description: `${PLANNER_TOOL_NOTE} Usual training weekdays, median session minutes, median exercises per session, top exercise pairings and the usual first exercise per pattern.`,
    inputSchema: schema({}),
  },
  {
    name: "get_load_suggestions",
    description: `${PLANNER_TOOL_NOTE} Suggested rep range, weight and reason for up to 12 exercises.`,
    inputSchema: schema(
      {
        exercise_ids: {
          type: "array",
          items: { type: "string" },
          maxItems: 12,
          description: "Exercise ids to get numbers for (1 to 12).",
        },
        roles: {
          type: "array",
          items: { type: "string", enum: ["primary", "accessory", "isolation"] },
          description: "Optional role per exercise, in the same order (default accessory).",
        },
      },
      ["exercise_ids"],
    ),
  },
  {
    name: "estimate_duration",
    description: `${PLANNER_TOOL_NOTE} Estimate minutes for a list of blocks in the AiPlanDraft shape and whether they fit the requested minutes.`,
    inputSchema: schema(
      {
        blocks: {
          type: "array",
          description:
            "Blocks as in the AiPlanDraft shape: { kind: 'single' | 'superset', exercises: [{ role, sets }] }.",
          items: { type: "object" },
        },
        minutes: { type: "integer", minimum: 15, maximum: 120 },
      },
      ["blocks", "minutes"],
    ),
  },
];

function stringArg(args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new ToolInputError(`"${name}" is required and must be a non-empty string.`);
  }
  return value.trim();
}

function numberArg(
  args: Record<string, unknown>,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) {
    throw new ToolInputError(`"${name}" must be a number.`);
  }
  return Math.min(Math.max(Math.trunc(parsed), min), max);
}

function optionalDate(args: Record<string, unknown>, name: string): string | null {
  const value = args[name];
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new ToolInputError(`"${name}" must be an ISO date (YYYY-MM-DD).`);
  }
  return value;
}

function round(value: number | string | null, digits = 1): number | null {
  if (value === null) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const factor = 10 ** digits;
  return Math.round(numeric * factor) / factor;
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return new Date(value).toISOString();
  return null;
}

async function rows<T>(pool: Pool, sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await pool.query(sql, params);
  return result.rows as T[];
}

async function muscleGroupNames(pool: Pool, userId: string): Promise<Map<string, string>> {
  const groups = await rows<{ id: string; name: string }>(
    pool,
    `SELECT id, name FROM muscle_groups
      WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name`,
    [userId],
  );
  return new Map(groups.map((group) => [group.id, group.name]));
}

async function getAthleteContext(pool: Pool, userId: string): Promise<unknown> {
  const [user] = await rows<{ display_name: string }>(
    pool,
    "SELECT display_name FROM users WHERE id = $1",
    [userId],
  );
  const [profile] = await rows<{
    username: string;
    weight_unit: string;
    dob: string | null;
    gender: string;
  }>(
    pool,
    `SELECT username, weight_unit, dob, gender FROM profiles
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY updated_at DESC LIMIT 1`,
    [userId],
  );
  const [split] = await rows<{ id: string; name: string }>(
    pool,
    `SELECT id, name FROM splits
      WHERE user_id = $1 AND is_active AND deleted_at IS NULL
      ORDER BY updated_at DESC LIMIT 1`,
    [userId],
  );
  const splitDays = split
    ? await rows<{ name: string; position: number; muscle_group_ids: string[] }>(
        pool,
        `SELECT name, position, muscle_group_ids FROM split_days
          WHERE user_id = $1 AND split_id = $2 AND deleted_at IS NULL
          ORDER BY position`,
        [userId, split.id],
      )
    : [];
  const [workoutStats] = await rows<{
    workouts: number;
    duration_seconds: number;
    last_workout_at: Date | null;
  }>(
    pool,
    `SELECT COUNT(*)::int AS workouts,
            COALESCE(SUM(duration_seconds), 0)::int AS duration_seconds,
            MAX(started_at) AS last_workout_at
       FROM workouts
      WHERE user_id = $1 AND deleted_at IS NULL AND status = 'completed'
        AND started_at >= NOW() - INTERVAL '30 days'`,
    [userId],
  );
  const [setStats] = await rows<{ sets: number; volume: number }>(
    pool,
    `SELECT COUNT(*)::int AS sets,
            COALESCE(SUM(s.weight * s.reps), 0)::float AS volume
       FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.user_id = s.user_id
       JOIN workouts w ON w.id = we.workout_id AND w.user_id = we.user_id
      WHERE s.user_id = $1 AND s.deleted_at IS NULL AND we.deleted_at IS NULL
        AND w.deleted_at IS NULL AND s.completed
        AND w.started_at >= NOW() - INTERVAL '30 days'`,
    [userId],
  );
  const [bodyWeight] = await rows<{ measured_at: Date; weight: number }>(
    pool,
    `SELECT measured_at, weight FROM body_weights
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY measured_at DESC LIMIT 1`,
    [userId],
  );
  const groups = await muscleGroupNames(pool, userId);

  return {
    athlete: {
      id: userId,
      displayName: user?.display_name ?? null,
      username: profile?.username ?? null,
      dob: profile?.dob ?? null,
      gender: profile?.gender ?? null,
      weightUnit: profile?.weight_unit === "kg" ? "kg" : "lbs",
    },
    activeSplit: split
      ? {
          name: split.name,
          days: splitDays.map((day) => ({
            name: day.name,
            position: day.position,
            muscleGroups: (day.muscle_group_ids ?? [])
              .map((id) => groups.get(id))
              .filter((name): name is string => Boolean(name)),
          })),
        }
      : null,
    last30Days: {
      workouts: Number(workoutStats?.workouts ?? 0),
      sets: Number(setStats?.sets ?? 0),
      volume: round(setStats?.volume ?? 0, 0),
      trainingMinutes: round((workoutStats?.duration_seconds ?? 0) / 60, 0),
      lastWorkoutAt: iso(workoutStats?.last_workout_at),
    },
    latestBodyWeight: bodyWeight
      ? { measuredAt: iso(bodyWeight.measured_at), weight: round(bodyWeight.weight) }
      : null,
  };
}

interface WorkoutRow {
  id: string;
  title: string;
  status: string;
  started_at: Date;
  ended_at: Date | null;
  duration_seconds: number | null;
  focus_label: string;
  notes: string;
}

interface WorkoutExerciseRow {
  id: string;
  workout_id: string;
  position: number;
  superset_id: string | null;
  notes: string;
  exercise_name: string | null;
  exercise_type: string | null;
}

interface SetRow {
  workout_exercise_id: string;
  position: number;
  weight: number;
  reps: number;
  completed: boolean;
  duration_seconds: number | null;
  distance: number | null;
  set_type: string | null;
}

async function getRecentWorkouts(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const limit = numberArg(args, "limit", 10, 1, 50);
  const workouts = await rows<WorkoutRow>(
    pool,
    `SELECT id, title, status, started_at, ended_at, duration_seconds,
            focus_label, notes
       FROM workouts
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY started_at DESC LIMIT $2`,
    [userId, limit],
  );
  if (workouts.length === 0) return { workouts: [] };

  const workoutIds = workouts.map((workout) => workout.id);
  const exercises = await rows<WorkoutExerciseRow>(
    pool,
    `SELECT we.id, we.workout_id, we.position, we.superset_id, we.notes,
            e.name AS exercise_name, e.type AS exercise_type
       FROM workout_exercises we
       LEFT JOIN exercises e ON e.id = we.exercise_id AND e.user_id = we.user_id
      WHERE we.user_id = $1 AND we.workout_id = ANY($2::text[])
        AND we.deleted_at IS NULL
      ORDER BY we.workout_id, we.position`,
    [userId, workoutIds],
  );
  const setRows = exercises.length
    ? await rows<SetRow>(
        pool,
        `SELECT s.workout_exercise_id, s.position, s.weight, s.reps, s.completed,
                s.duration_seconds, s.distance, st.name AS set_type
           FROM sets s
           LEFT JOIN set_types st ON st.id = s.set_type_id AND st.user_id = s.user_id
          WHERE s.user_id = $1 AND s.workout_exercise_id = ANY($2::text[])
            AND s.deleted_at IS NULL
          ORDER BY s.workout_exercise_id, s.position`,
        [userId, exercises.map((exercise) => exercise.id)],
      )
    : [];

  const setsByExercise = new Map<string, SetRow[]>();
  for (const set of setRows) {
    const list = setsByExercise.get(set.workout_exercise_id) ?? [];
    list.push(set);
    setsByExercise.set(set.workout_exercise_id, list);
  }

  const exercisesByWorkout = new Map<string, WorkoutExerciseRow[]>();
  for (const exercise of exercises) {
    const list = exercisesByWorkout.get(exercise.workout_id) ?? [];
    list.push(exercise);
    exercisesByWorkout.set(exercise.workout_id, list);
  }

  return {
    workouts: workouts.map((workout) => ({
      id: workout.id,
      title: workout.title,
      status: workout.status,
      startedAt: iso(workout.started_at),
      endedAt: iso(workout.ended_at),
      durationMinutes: round((workout.duration_seconds ?? 0) / 60, 0),
      focus: workout.focus_label,
      notes: workout.notes,
      exercises: (exercisesByWorkout.get(workout.id) ?? []).map((exercise) => ({
        name: exercise.exercise_name,
        type: exercise.exercise_type,
        position: exercise.position,
        supersetId: exercise.superset_id,
        notes: exercise.notes,
        sets: (setsByExercise.get(exercise.id) ?? []).map((set) => ({
          position: set.position,
          setType: set.set_type,
          weight: round(set.weight),
          reps: set.reps,
          completed: set.completed,
          durationSeconds: set.duration_seconds,
          distance: set.distance === null ? null : round(set.distance, 2),
        })),
      })),
    })),
  };
}

interface HistoryRow {
  workout_id: string;
  started_at: Date;
  top_weight: number;
  best_e1rm: number;
  volume: number;
  set_count: number;
}

async function getExerciseHistory(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const wanted = stringArg(args, "exercise");
  const limit = numberArg(args, "limit", 20, 1, 50);

  const [exercise] = await rows<{ id: string; name: string }>(
    pool,
    `SELECT id, name FROM exercises
      WHERE user_id = $1 AND deleted_at IS NULL
        AND (id = $2 OR LOWER(name) = LOWER($2))
      ORDER BY LOWER(name) LIMIT 1`,
    [userId, wanted],
  );
  if (!exercise) return { exercise: { name: wanted }, found: false, sessions: [] };

  const sessions = await rows<HistoryRow>(
    pool,
    `SELECT w.id AS workout_id, w.started_at,
            MAX(s.weight)::float AS top_weight,
            MAX(s.weight * (1 + s.reps / 30.0))::float AS best_e1rm,
            SUM(s.weight * s.reps)::float AS volume,
            COUNT(*)::int AS set_count
       FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.user_id = s.user_id
       JOIN workouts w ON w.id = we.workout_id AND w.user_id = we.user_id
      WHERE s.user_id = $1 AND we.exercise_id = $2
        AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND w.deleted_at IS NULL
        AND s.completed AND s.weight > 0 AND s.reps > 0
      GROUP BY w.id, w.started_at
      ORDER BY w.started_at DESC
      LIMIT $3`,
    [userId, exercise.id, limit],
  );

  return {
    exercise: { id: exercise.id, name: exercise.name },
    found: true,
    sessions: sessions.reverse().map((session) => ({
      workoutId: session.workout_id,
      date: iso(session.started_at),
      topWeight: round(session.top_weight),
      bestE1rm: round(session.best_e1rm),
      volume: round(session.volume, 0),
      sets: Number(session.set_count),
    })),
  };
}

async function getPersonalRecords(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const limit = numberArg(args, "limit", 50, 1, 200);

  const heaviest = await rows<{
    exercise: string;
    heaviest_weight: number;
    best_e1rm: number;
    reps: number;
  }>(
    pool,
    `SELECT e.name AS exercise,
            MAX(s.weight)::float AS heaviest_weight,
            MAX(s.weight * (1 + s.reps / 30.0))::float AS best_e1rm,
            (ARRAY_AGG(s.reps ORDER BY s.weight DESC))[1]::int AS reps
       FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.user_id = s.user_id
       JOIN workouts w ON w.id = we.workout_id AND w.user_id = we.user_id
       JOIN exercises e ON e.id = we.exercise_id AND e.user_id = we.user_id
      WHERE s.user_id = $1 AND s.completed AND s.weight > 0 AND s.reps > 0
        AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND w.deleted_at IS NULL
        AND e.deleted_at IS NULL
      GROUP BY e.id, e.name
      ORDER BY e.name
      LIMIT $2`,
    [userId, limit],
  );

  const volumes = await rows<{ exercise: string; max_session_volume: number }>(
    pool,
    `SELECT exercise, MAX(volume)::float AS max_session_volume
       FROM (
         SELECT e.name AS exercise, w.id AS workout_id,
                SUM(s.weight * s.reps)::float AS volume
           FROM sets s
           JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.user_id = s.user_id
           JOIN workouts w ON w.id = we.workout_id AND w.user_id = we.user_id
           JOIN exercises e ON e.id = we.exercise_id AND e.user_id = we.user_id
          WHERE s.user_id = $1 AND s.completed
            AND s.deleted_at IS NULL AND we.deleted_at IS NULL AND w.deleted_at IS NULL
            AND e.deleted_at IS NULL
          GROUP BY e.name, w.id
       ) sessions
      GROUP BY exercise`,
    [userId],
  );
  const volumeByExercise = new Map(
    volumes.map((row) => [row.exercise, Number(row.max_session_volume)]),
  );

  return {
    records: heaviest.map((row) => ({
      exercise: row.exercise,
      heaviestWeight: round(row.heaviest_weight),
      heaviestWeightReps: Number(row.reps),
      bestE1rm: round(row.best_e1rm),
      maxSessionVolume: round(volumeByExercise.get(row.exercise) ?? 0, 0),
    })),
  };
}

async function getBodyWeights(
  pool: Pool,
  userId: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const from = optionalDate(args, "from");
  const to = optionalDate(args, "to");
  const limit = numberArg(args, "limit", 200, 1, 1000);

  const entries = await rows<{ measured_at: Date; weight: number }>(
    pool,
    `SELECT measured_at, weight FROM body_weights
      WHERE user_id = $1 AND deleted_at IS NULL
        AND ($2::timestamptz IS NULL OR measured_at >= $2::timestamptz)
        AND ($3::timestamptz IS NULL OR measured_at <= $3::timestamptz)
      ORDER BY measured_at ASC
      LIMIT $4`,
    [userId, from, to, limit],
  );

  const weights = entries.map((entry) => Number(entry.weight));
  const first = weights.at(0) ?? null;
  const last = weights.at(-1) ?? null;

  return {
    from,
    to,
    entries: entries.map((entry) => ({
      measuredAt: iso(entry.measured_at),
      weight: round(entry.weight),
    })),
    summary: {
      count: entries.length,
      first: round(first),
      last: round(last),
      change: first === null || last === null ? null : round(last - first),
      min: weights.length ? round(Math.min(...weights)) : null,
      max: weights.length ? round(Math.max(...weights)) : null,
    },
  };
}

async function getSplits(pool: Pool, userId: string): Promise<unknown> {
  const splits = await rows<{ id: string; name: string; is_active: boolean }>(
    pool,
    `SELECT id, name, is_active FROM splits
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY is_active DESC, name`,
    [userId],
  );
  const days = await rows<{
    id: string;
    split_id: string;
    name: string;
    position: number;
    muscle_group_ids: string[];
  }>(
    pool,
    `SELECT id, split_id, name, position, muscle_group_ids FROM split_days
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY position`,
    [userId],
  );
  const groups = await muscleGroupNames(pool, userId);

  return {
    splits: splits.map((split) => ({
      id: split.id,
      name: split.name,
      active: split.is_active,
      days: days
        .filter((day) => day.split_id === split.id)
        .map((day) => ({
          id: day.id,
          name: day.name,
          position: day.position,
          muscleGroups: (day.muscle_group_ids ?? [])
            .map((id) => groups.get(id))
            .filter((name): name is string => Boolean(name)),
        })),
    })),
  };
}

export async function runTool(
  pool: Pool,
  userId: string,
  name: string,
  args: Record<string, unknown>,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<unknown> {
  switch (name) {
    case "get_athlete_context":
      return getAthleteContext(pool, userId);
    case "get_recent_workouts":
      return getRecentWorkouts(pool, userId, args);
    case "get_exercise_history":
      // One tool, two argument shapes: the planner passes exercise_id/days.
      if (args.exercise_id !== undefined || args.days !== undefined) {
        return getExerciseHistoryTool(pool, userId, args, today);
      }
      return getExerciseHistory(pool, userId, args);
    case "get_personal_records":
      return getPersonalRecords(pool, userId, args);
    case "get_body_weights":
      return getBodyWeights(pool, userId, args);
    case "get_splits":
      return getSplits(pool, userId);
    case "get_exercise_catalog":
      return getExerciseCatalogTool(pool, userId, args, today);
    case "get_exercise_recency":
      return getExerciseRecencyTool(pool, userId, args, today);
    case "get_training_balance":
      return getTrainingBalanceTool(pool, userId, args, today);
    case "get_habits":
      return getHabitsTool(pool, userId, args, today);
    case "get_load_suggestions":
      return getLoadSuggestionsTool(pool, userId, args, today);
    case "estimate_duration":
      return estimateDurationTool(pool, userId, args, today);
    default:
      throw new ToolInputError(`Unknown tool "${name}".`);
  }
}

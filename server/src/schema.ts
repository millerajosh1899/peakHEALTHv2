/**
 * The database schema, in one place.
 *
 * Column names and value shapes come from `src/lib/db-types.ts` in the app: the
 * wire format is the stored row, so there is no mapping layer and no camelCase
 * anywhere in this file.
 *
 * Every synced table also carries:
 *  - `user_id` (the token's user; the pushed `user_id` is ignored),
 *  - `sync_seq`, a globally increasing integer shared by all 13 tables, which is
 *    the pull cursor. One sequence for every table is what makes the cursor
 *    monotonic across tables.
 */

/** The 13 synced tables, in the contract's foreign-key push order. */
export const SYNC_TABLES = [
  "profiles",
  "gyms",
  "muscle_groups",
  "set_types",
  "plates",
  "equipment",
  "exercises",
  "splits",
  "split_days",
  "workouts",
  "workout_exercises",
  "sets",
  "body_weights",
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

export function isSyncTable(value: string): value is SyncTable {
  return (SYNC_TABLES as readonly string[]).includes(value);
}

export interface ColumnDef {
  readonly name: string;
  /** SQL type when the column is created. */
  readonly sql: string;
  /** jsonb: serialise objects/arrays, keep strings as they are. */
  readonly json?: boolean;
  /** Timestamptz: ISO strings in, ISO strings out. */
  readonly timestamp?: boolean;
}

/** `BaseRow` fields every synced table shares (`src/lib/db-types.ts`). */
export const ENVELOPE_COLUMNS: readonly ColumnDef[] = [
  { name: "created_at", sql: "TIMESTAMPTZ NOT NULL DEFAULT NOW()", timestamp: true },
  { name: "updated_at", sql: "TIMESTAMPTZ NOT NULL DEFAULT NOW()", timestamp: true },
  { name: "deleted_at", sql: "TIMESTAMPTZ", timestamp: true },
  { name: "deleted", sql: "SMALLINT NOT NULL DEFAULT 0" },
];

/** Table-specific columns, in the order the app's row types declare them. */
const TABLE_COLUMNS: Record<SyncTable, readonly ColumnDef[]> = {
  profiles: [
    { name: "username", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "avatar_url", sql: "TEXT" },
    { name: "dob", sql: "TEXT" },
    { name: "gender", sql: "TEXT NOT NULL DEFAULT 'prefer_not'" },
    { name: "weight_unit", sql: "TEXT NOT NULL DEFAULT 'lbs'" },
    { name: "theme_mode", sql: "TEXT NOT NULL DEFAULT 'system'" },
    { name: "accent", sql: "TEXT NOT NULL DEFAULT 'indigo'" },
    { name: "nav_orientation", sql: "TEXT NOT NULL DEFAULT 'bottom'" },
    { name: "last_gym_id", sql: "TEXT" },
  ],
  gyms: [{ name: "name", sql: "TEXT NOT NULL DEFAULT ''" }],
  muscle_groups: [{ name: "name", sql: "TEXT NOT NULL DEFAULT ''" }],
  set_types: [
    { name: "name", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "counts_for_prs", sql: "BOOLEAN NOT NULL DEFAULT TRUE" },
    { name: "sort_order", sql: "INTEGER NOT NULL DEFAULT 0" },
  ],
  plates: [
    { name: "weight", sql: "DOUBLE PRECISION NOT NULL DEFAULT 0" },
    { name: "unit", sql: "TEXT NOT NULL DEFAULT 'lbs'" },
  ],
  equipment: [
    { name: "name", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "gym_ids", sql: "JSONB NOT NULL DEFAULT '[]'::jsonb", json: true },
  ],
  exercises: [
    { name: "name", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "type", sql: "TEXT NOT NULL DEFAULT 'weight'" },
    { name: "equipment_id", sql: "TEXT" },
    {
      name: "muscle_group_ids",
      sql: "JSONB NOT NULL DEFAULT '[]'::jsonb",
      json: true,
    },
    { name: "notes", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "plate_calc_enabled", sql: "BOOLEAN NOT NULL DEFAULT FALSE" },
    { name: "bar_weight", sql: "DOUBLE PRECISION NOT NULL DEFAULT 45" },
    { name: "plate_mode", sql: "TEXT NOT NULL DEFAULT 'per_side'" },
  ],
  splits: [
    { name: "name", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "is_active", sql: "BOOLEAN NOT NULL DEFAULT FALSE" },
  ],
  split_days: [
    { name: "split_id", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "name", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "position", sql: "INTEGER NOT NULL DEFAULT 0" },
    {
      name: "muscle_group_ids",
      sql: "JSONB NOT NULL DEFAULT '[]'::jsonb",
      json: true,
    },
  ],
  workouts: [
    { name: "title", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "status", sql: "TEXT NOT NULL DEFAULT 'active'" },
    { name: "started_at", sql: "TIMESTAMPTZ NOT NULL", timestamp: true },
    { name: "ended_at", sql: "TIMESTAMPTZ", timestamp: true },
    { name: "paused_at", sql: "TIMESTAMPTZ", timestamp: true },
    { name: "paused_total_seconds", sql: "INTEGER NOT NULL DEFAULT 0" },
    { name: "duration_seconds", sql: "INTEGER" },
    { name: "gym_id", sql: "TEXT" },
    { name: "gym_other", sql: "TEXT" },
    { name: "split_day_id", sql: "TEXT" },
    { name: "focus_label", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "notes", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "plan_id", sql: "TEXT" },
  ],
  workout_exercises: [
    { name: "workout_id", sql: "TEXT NOT NULL" },
    { name: "exercise_id", sql: "TEXT NOT NULL" },
    { name: "position", sql: "INTEGER NOT NULL DEFAULT 0" },
    { name: "superset_id", sql: "TEXT" },
    { name: "notes", sql: "TEXT NOT NULL DEFAULT ''" },
  ],
  sets: [
    { name: "workout_exercise_id", sql: "TEXT NOT NULL" },
    { name: "position", sql: "INTEGER NOT NULL DEFAULT 0" },
    { name: "set_type_id", sql: "TEXT NOT NULL DEFAULT ''" },
    { name: "weight", sql: "DOUBLE PRECISION NOT NULL DEFAULT 0" },
    { name: "reps", sql: "INTEGER NOT NULL DEFAULT 0" },
    { name: "duration_seconds", sql: "INTEGER" },
    { name: "distance", sql: "DOUBLE PRECISION" },
    { name: "speed", sql: "DOUBLE PRECISION" },
    { name: "completed", sql: "BOOLEAN NOT NULL DEFAULT TRUE" },
    { name: "completed_at", sql: "TIMESTAMPTZ", timestamp: true },
    { name: "plate_config", sql: "JSONB", json: true },
    { name: "is_pr", sql: "BOOLEAN NOT NULL DEFAULT FALSE" },
    { name: "is_active_pr", sql: "BOOLEAN NOT NULL DEFAULT FALSE" },
    { name: "pr_type", sql: "TEXT" },
    { name: "target_reps_min", sql: "INTEGER" },
    { name: "target_reps_max", sql: "INTEGER" },
  ],
  body_weights: [
    { name: "measured_at", sql: "TIMESTAMPTZ NOT NULL", timestamp: true },
    { name: "weight", sql: "DOUBLE PRECISION NOT NULL DEFAULT 0" },
  ],
};

/** `id`, `user_id`, the envelope, then the table's own columns. */
export function tableColumns(table: SyncTable): readonly ColumnDef[] {
  return [
    { name: "id", sql: "TEXT" },
    { name: "user_id", sql: "UUID" },
    ...ENVELOPE_COLUMNS,
    ...TABLE_COLUMNS[table],
  ];
}

/** Every column a push may write, in insert order. */
export function writableColumns(table: SyncTable): readonly ColumnDef[] {
  return tableColumns(table);
}

/** The columns a pull returns (everything the app stores; never `sync_seq`). */
export function readableColumns(table: SyncTable): readonly string[] {
  return tableColumns(table).map((column) => column.name);
}

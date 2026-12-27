import type { Pool, PoolClient } from "pg";
import { SYNC_TABLES, tableColumns } from "./schema.ts";

/**
 * Idempotent migrations, run with `DATABASE_URL_ADMIN` at boot.
 *
 * `CREATE TABLE IF NOT EXISTS` covers a fresh database and `ALTER TABLE ... ADD
 * COLUMN IF NOT EXISTS` covers a database created by an earlier build, so
 * starting the server again is always safe. Nothing is ever dropped.
 */
export async function migrate(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const nowIso = new Date().toISOString();

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        avatar_ext TEXT,
        avatar_version BIGINT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    // Login is case-insensitive, so the uniqueness rule is too.
    await client.query(
      "CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (LOWER(username))",
    );

    await client.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(
      "CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id)",
    );
    await client.query(
      "CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at)",
    );

    await client.query(`
      CREATE TABLE IF NOT EXISTS coach_messages (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        question TEXT,
        answer TEXT,
        error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(
      "CREATE INDEX IF NOT EXISTS coach_messages_user_created_idx ON coach_messages (user_id, created_at DESC)",
    );

    // One sequence shared by every synced table, so `sync_seq` (and therefore
    // the pull cursor) is monotonic across all 13 tables, not per table.
    await client.query("CREATE SEQUENCE IF NOT EXISTS sync_seq_seq");

    for (const table of SYNC_TABLES) {
      await client.query(`
        CREATE TABLE IF NOT EXISTS ${table} (
          id TEXT PRIMARY KEY,
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sync_seq BIGINT NOT NULL DEFAULT nextval('sync_seq_seq')
        )
      `);

      for (const column of tableColumns(table)) {
        if (column.name === "id" || column.name === "user_id") continue;
        await client.query(
          `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column.name} ${column.sql}`,
        );
      }

      await client.query(
        `CREATE INDEX IF NOT EXISTS ${table}_user_sync_idx ON ${table} (user_id, sync_seq)`,
      );
      await client.query(
        `CREATE INDEX IF NOT EXISTS ${table}_user_live_idx ON ${table} (user_id) WHERE deleted_at IS NULL`,
      );
    }

    // Duplicates with the same name or number must go before the unique
    // indexes below can be created.
    await dedupeLiveRows(client, nowIso);

    // One live row per value: a second device uploading its own copy of
    // "Cable" or "Warm-up" is rejected instead of adding another row.
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gyms_user_name_live_idx
        ON gyms (user_id, LOWER(name)) WHERE deleted_at IS NULL
    `);
    for (const table of ["muscle_groups", "set_types", "equipment"] as const) {
      await client.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS ${table}_user_name_live_idx
          ON ${table} (user_id, LOWER(name)) WHERE deleted_at IS NULL
      `);
    }
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS plates_user_weight_unit_live_idx
        ON plates (user_id, weight, unit) WHERE deleted_at IS NULL
    `);
    // Profiles is a singleton per account.
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS profiles_user_live_idx
        ON profiles (user_id) WHERE deleted_at IS NULL
    `);

    // Server-only planner records. Never part of SYNC_TABLES.
    await client.query(`
      CREATE TABLE IF NOT EXISTS workout_plans (
        id          UUID PRIMARY KEY,
        user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        status      TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','started','completed','discarded')),
        source      TEXT NOT NULL CHECK (source IN ('ai','engine')),
        request     JSONB NOT NULL,
        plan        JSONB NOT NULL,
        context     JSONB,
        ai_raw      JSONB,
        validation  JSONB,
        workout_id  TEXT
      )
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS workout_plans_user_created_idx
        ON workout_plans (user_id, created_at DESC)
    `);

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  await grantRoles(pool);
}

interface LiveListRow {
  id: string;
  user_id: string;
  name: string;
}

/**
 * Collapse duplicate live rows left by older builds.
 *
 * Each fresh install used to seed its own random ids, so signing in on several
 * devices uploaded several rows with the same name (or the same plate weight)
 * and several profile rows. Keep the newest row per value, move references onto
 * it, and soft-delete the rest. Tombstones get a new `sync_seq`, so each device
 * hides the extra rows on its next pull.
 */
async function dedupeLiveRows(client: PoolClient, nowIso: string): Promise<void> {
  await dedupeNamed(client, "muscle_groups", nowIso);
  await dedupeNamed(client, "set_types", nowIso);
  await dedupeNamed(client, "equipment", nowIso);
  await dedupePlates(client, nowIso);
  await dedupeProfiles(client, nowIso);
}

async function tombstone(
  client: PoolClient,
  table: string,
  id: string,
  nowIso: string,
): Promise<void> {
  await client.query(
    `UPDATE ${table}
        SET deleted = 1, deleted_at = $2, updated_at = $2,
            sync_seq = nextval('sync_seq_seq')
      WHERE id = $1`,
    [id, nowIso],
  );
}

async function dedupeNamed(
  client: PoolClient,
  table: "muscle_groups" | "set_types" | "equipment",
  nowIso: string,
): Promise<void> {
  const { rows } = await client.query<LiveListRow>(
    `SELECT id, user_id, name FROM ${table}
      WHERE deleted_at IS NULL
      ORDER BY updated_at DESC, created_at DESC, id ASC`,
  );

  const keep = new Map<string, string>();
  for (const row of rows) {
    const key = `${row.user_id}\u0000${row.name.trim().toLowerCase()}`;
    const keeperId = keep.get(key);
    if (keeperId === undefined) {
      keep.set(key, row.id);
      continue;
    }
    await moveReferences(client, table, keeperId, row, nowIso);
    await tombstone(client, table, row.id, nowIso);
  }
}

/** Point rows that referenced the removed duplicate at the row that is kept. */
async function moveReferences(
  client: PoolClient,
  table: "muscle_groups" | "set_types" | "equipment",
  keeperId: string,
  duplicate: LiveListRow,
  nowIso: string,
): Promise<void> {
  if (table === "set_types") {
    await client.query(
      `UPDATE sets
          SET set_type_id = $1, updated_at = $3,
              sync_seq = nextval('sync_seq_seq')
        WHERE user_id = $2 AND set_type_id = $4 AND deleted_at IS NULL`,
      [keeperId, duplicate.user_id, nowIso, duplicate.id],
    );
    return;
  }
  if (table === "equipment") {
    await client.query(
      `UPDATE exercises
          SET equipment_id = $1, updated_at = $3,
              sync_seq = nextval('sync_seq_seq')
        WHERE user_id = $2 AND equipment_id = $4 AND deleted_at IS NULL`,
      [keeperId, duplicate.user_id, nowIso, duplicate.id],
    );
    return;
  }
  await replaceInArray(client, "exercises", keeperId, duplicate, nowIso);
  await replaceInArray(client, "split_days", keeperId, duplicate, nowIso);
}

async function replaceInArray(
  client: PoolClient,
  table: "exercises" | "split_days",
  keeperId: string,
  duplicate: LiveListRow,
  nowIso: string,
): Promise<void> {
  const { rows } = await client.query<{ id: string; muscle_group_ids: unknown }>(
    `SELECT id, muscle_group_ids FROM ${table}
      WHERE user_id = $1 AND deleted_at IS NULL`,
    [duplicate.user_id],
  );

  for (const row of rows) {
    const value = row.muscle_group_ids;
    if (!Array.isArray(value) || !value.includes(duplicate.id)) continue;
    const ids = [
      ...new Set(value.map((id) => (id === duplicate.id ? keeperId : String(id)))),
    ];
    await client.query(
      `UPDATE ${table}
          SET muscle_group_ids = $1::jsonb, updated_at = $3,
              sync_seq = nextval('sync_seq_seq')
        WHERE id = $2`,
      [JSON.stringify(ids), row.id, nowIso],
    );
  }
}

async function dedupePlates(client: PoolClient, nowIso: string): Promise<void> {
  const { rows } = await client.query<{
    id: string;
    user_id: string;
    weight: number;
    unit: string;
  }>(
    `SELECT id, user_id, weight, unit FROM plates
      WHERE deleted_at IS NULL
      ORDER BY updated_at DESC, created_at DESC, id ASC`,
  );

  const keep = new Set<string>();
  for (const row of rows) {
    const key = `${row.user_id}\u0000${Number(row.weight)}\u0000${row.unit}`;
    if (!keep.has(key)) {
      keep.add(key);
      continue;
    }
    await tombstone(client, "plates", row.id, nowIso);
  }
}

async function dedupeProfiles(client: PoolClient, nowIso: string): Promise<void> {
  const { rows } = await client.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM profiles
      WHERE deleted_at IS NULL
      ORDER BY updated_at DESC, created_at DESC, id ASC`,
  );

  const keep = new Set<string>();
  for (const row of rows) {
    if (!keep.has(row.user_id)) {
      keep.add(row.user_id);
      continue;
    }
    await tombstone(client, "profiles", row.id, nowIso);
  }
}

/**
 * Create the two service roles if they are missing and grant what each needs.
 *
 * This runs as the admin connection, which usually owns the tables. When that
 * connection cannot create roles (a managed database, or a non-superuser), the
 * grants are skipped with a warning instead of failing the boot: the compose
 * file creates the roles for a normal home-server install.
 */
async function grantRoles(pool: Pool): Promise<void> {
  const syncedTables = SYNC_TABLES.join(", ");

  try {
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ph_api') THEN
          CREATE ROLE ph_api LOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ph_coach_ro') THEN
          CREATE ROLE ph_coach_ro LOGIN;
        END IF;
      END
      $$;
    `);
  } catch (error) {
    console.warn(
      "[migrate] could not create roles ph_api/ph_coach_ro (create them yourself if the API/coach URLs use them):",
      error instanceof Error ? error.message : error,
    );
    return;
  }

  const statements = [
    "GRANT USAGE ON SCHEMA public TO ph_api, ph_coach_ro",
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ${syncedTables}, sessions TO ph_api`,
    "GRANT SELECT, INSERT, UPDATE, DELETE ON coach_messages TO ph_api",
    "GRANT SELECT, INSERT, UPDATE, DELETE ON workout_plans TO ph_api",
    "GRANT SELECT, UPDATE ON users TO ph_api",
    "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ph_api",
    `GRANT SELECT ON ${syncedTables} TO ph_coach_ro`,
    // The coach resolves `session_token` to a user without write access.
    "GRANT SELECT ON sessions TO ph_coach_ro",
    "GRANT SELECT (id, username, display_name) ON users TO ph_coach_ro",
    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ph_api",
    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ph_api",
  ];

  for (const statement of statements) {
    try {
      await pool.query(statement);
    } catch (error) {
      console.warn(
        `[migrate] grant skipped (${statement}):`,
        error instanceof Error ? error.message : error,
      );
    }
  }
}

/**
 * Retry migrations until they succeed.
 *
 * Compose can start the API a second before Postgres accepts connections; this
 * keeps the process alive and ready instead of crash-looping.
 */
export function startMigrations(
  pool: Pool,
  retryMs = 15_000,
): { stop: () => void; ready: Promise<void> } {
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const ready = new Promise<void>((resolve) => {
    const attempt = async (): Promise<void> => {
      if (stopped) return;
      try {
        await migrate(pool);
        console.log("[migrate] schema is up to date");
        resolve();
      } catch (error) {
        console.error(
          "[migrate] failed, retrying in",
          `${retryMs / 1000}s:`,
          error instanceof Error ? error.message : error,
        );
        if (stopped) return;
        timer = setTimeout(() => void attempt(), retryMs);
        // Never rejects: the server stays up and /healthz keeps reporting
        // db:false until the database arrives.
      }
    };
    void attempt();
  });

  return {
    ready,
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}

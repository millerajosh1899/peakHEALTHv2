import type { Pool } from "pg";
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

    // The contract's example of a rejected row: one live gym per name per user.
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gyms_user_name_live_idx
        ON gyms (user_id, LOWER(name)) WHERE deleted_at IS NULL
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

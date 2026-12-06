import pg from "pg";

/** Postgres pools: one per connection role (admin, api, coach read-only). */
export type DbPool = pg.Pool;

export function createPool(connectionString: string, max = 10): DbPool {
  const pool = new pg.Pool({
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on("error", (error: Error) => {
    // An idle client dying (database restart, network blip) must not take the
    // process down; the next query reconnects.
    console.error("[db] idle client error:", error.message);
  });
  return pool;
}

/** `true` when `SELECT 1` succeeds, for `/healthz`. */
export async function pingDatabase(pool: DbPool): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    return true;
  } catch (error) {
    console.error("[db] health check failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

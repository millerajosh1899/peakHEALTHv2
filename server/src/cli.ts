#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { loadAdminDatabaseUrl } from "./env.ts";
import { createPool } from "./db.ts";
import { migrate } from "./migrate.ts";
import { hashPassword } from "./passwords.ts";
import { resolveTags } from "./planner/defaultTags.ts";

/**
 * Admin CLI. Runs with `DATABASE_URL_ADMIN`, so it can insert users and their
 * first profile row even though the API role cannot create accounts.
 *
 *   node dist/cli.js user:create <username> --display "<Display Name>"
 *   node dist/cli.js user:list
 */

const USAGE = `peakHEALTH server CLI

  node dist/cli.js user:create <username> --display "<Display Name>"
      Prompts for a password (hidden) and creates the user plus their profile.

  node dist/cli.js user:list
      Prints id, username, display name and creation time.

  node dist/cli.js planner:untagged <username>
      Prints name and id of the user's exercises that have no movement tag.

Environment: DATABASE_URL_ADMIN (required). Run migrations automatically.`;

function fail(message: string): never {
  throw new Error(message);
}

function readFlag(args: readonly string[], name: string): string | null {
  const prefix = `${name}=`;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === name) return args[index + 1] ?? null;
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  return null;
}

/** Read a password from a TTY with echo disabled. */
function promptPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    fail("user:create needs an interactive terminal; stdin is not a TTY.");
  }
  process.stdout.write(prompt);

  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    let value = "";
    let done = false;

    const finish = (error?: Error): void => {
      if (done) return;
      done = true;
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk: string | Buffer): void => {
      const text = chunk.toString();
      for (const character of text) {
        if (character === "\r" || character === "\n" || character === "\u0004") {
          finish();
          return;
        }
        if (character === "\u0003") {
          finish(new Error("Cancelled."));
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (character >= " ") value += character;
      }
    };

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
  });
}

async function createUser(pool: Pool, args: readonly string[]): Promise<void> {
  const username = args[0];
  if (!username || username.startsWith("--")) {
    fail('Usage: user:create <username> --display "<Display Name>"');
  }
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(username)) {
    fail("Username must be 1–64 characters: letters, digits, dot, dash or underscore.");
  }
  const displayName = (readFlag(args, "--display") ?? "").trim() || username;

  const password = await promptPassword(`Password for ${username}: `);
  if (password.length < 8) fail("Password must be at least 8 characters.");
  const repeated = await promptPassword("Repeat password: ");
  if (repeated !== password) fail("Passwords do not match.");

  const id = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ($1, $2, $3, $4)`,
      [id, username, displayName, hashPassword(password)],
    );
    // The profile row is the athlete's starting point; the app's own profile
    // push updates it once the device signs in.
    await client.query(
      `INSERT INTO profiles
         (id, user_id, username, gender, weight_unit, theme_mode, accent,
          nav_orientation, deleted, created_at, updated_at)
       VALUES ($1, $2, $3, 'prefer_not', 'lbs', 'system', 'indigo', 'bottom', 0, NOW(), NOW())`,
      [id, id, username],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if ((error as { code?: string }).code === "23505") {
      fail(`User "${username}" already exists.`);
    }
    throw error;
  } finally {
    client.release();
  }

  console.log(`Created user ${username} (${id}) with display name "${displayName}".`);
}

async function listUsers(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{
    id: string;
    username: string;
    display_name: string;
    created_at: Date;
  }>(
    `SELECT id, username, display_name, created_at
       FROM users ORDER BY LOWER(username)`,
  );

  if (rows.length === 0) {
    console.log("No users yet. Create one with: node dist/cli.js user:create <username>");
    return;
  }

  const headers = ["id", "username", "display_name", "created_at"] as const;
  const table = rows.map((row) => [
    row.id,
    row.username,
    row.display_name,
    new Date(row.created_at).toISOString(),
  ]);
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...table.map((cells) => (cells[index] ?? "").length)),
  );

  const line = (cells: readonly string[]): string =>
    cells.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join("  ").trimEnd();

  console.log(line(headers));
  console.log(widths.map((width) => "-".repeat(width)).join("  "));
  for (const row of table) console.log(line(row));
}

async function untaggedExercises(pool: Pool, args: readonly string[]): Promise<void> {
  const username = args[0];
  if (!username || username.startsWith("--")) {
    fail("Usage: planner:untagged <username>");
  }
  const { rows: users } = await pool.query<{ id: string; display_name: string }>(
    "SELECT id, display_name FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1",
    [username],
  );
  const user = users[0];
  if (!user) fail(`User "${username}" not found.`);

  const { rows: exercises } = await pool.query<{
    id: string;
    name: string;
    equipment_id: string | null;
  }>(
    `SELECT id, name, equipment_id FROM exercises
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY name, id`,
    [user.id],
  );
  const { rows: equipment } = await pool.query<{ id: string; name: string }>(
    "SELECT id, name FROM equipment WHERE user_id = $1 AND deleted_at IS NULL",
    [user.id],
  );
  const equipmentNames = new Map(equipment.map((row) => [row.id, row.name]));

  const untagged: Array<{ id: string; name: string }> = [];
  for (const exercise of exercises) {
    const equipmentName = exercise.equipment_id
      ? equipmentNames.get(exercise.equipment_id) ?? null
      : null;
    if (resolveTags(exercise.name, equipmentName).tagSource === "unknown") {
      untagged.push({ id: exercise.id, name: exercise.name });
    }
  }

  if (untagged.length === 0) {
    console.log(`All ${exercises.length} exercise(s) for ${user.display_name} have a known movement tag.`);
    return;
  }
  console.log(`${untagged.length} of ${exercises.length} exercise(s) have no movement tag:`);
  for (const exercise of untagged) {
    console.log(`  ${exercise.name}  ${exercise.id}`);
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h") {
    console.log(USAGE);
    process.exitCode = command ? 0 : 1;
    return;
  }

  const pool = createPool(loadAdminDatabaseUrl(), 2);
  try {
    // Make the CLI usable on a brand-new database, before the API has started.
    await migrate(pool);

    if (command === "user:create") {
      await createUser(pool, args);
    } else if (command === "user:list") {
      await listUsers(pool);
    } else if (command === "planner:untagged") {
      await untaggedExercises(pool, args);
    } else {
      console.error(`Unknown command "${command}".\n\n${USAGE}`);
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

import type { IncomingMessage } from "node:http";
import type { Pool } from "pg";
import { HttpError } from "./http.ts";
import { hashToken, newSessionToken } from "./passwords.ts";

/** Contract §2.2: tokens last 180 days, sliding. */
export const SESSION_TTL_DAYS = 180;
/** Refresh the expiry only when it is a day short of the full window. */
const REFRESH_AFTER_DAYS = 179;

export interface AuthUser {
  readonly id: string;
  readonly username: string;
  readonly displayName: string;
}

export interface Auth {
  readonly user: AuthUser;
  readonly token: string;
}

interface SessionRow {
  user_id: string;
  expires_at: Date;
  username: string;
  display_name: string;
}

export function bearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}

/** Store only the hash of a fresh random token; return the token itself once. */
export async function createSession(pool: Pool, userId: string): Promise<string> {
  const token = newSessionToken();
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, NOW() + make_interval(days => $3::int))`,
    [hashToken(token), userId, SESSION_TTL_DAYS],
  );
  return token;
}

export async function destroySession(pool: Pool, token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}

/** Resolve a bearer token to its user, sliding the expiry forward. */
export async function authenticate(pool: Pool, req: IncomingMessage): Promise<Auth | null> {
  const token = bearerToken(req);
  if (!token) return null;
  const tokenHash = hashToken(token);

  const { rows } = await pool.query<SessionRow>(
    `SELECT s.user_id, s.expires_at, u.username, u.display_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [tokenHash],
  );

  const row = rows[0];
  if (!row) return null;

  const expiresAt = new Date(row.expires_at).getTime();
  const now = Date.now();
  if (expiresAt <= now) {
    await pool.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
    return null;
  }

  if (expiresAt < now + REFRESH_AFTER_DAYS * 86_400_000) {
    await pool.query(
      `UPDATE sessions SET expires_at = NOW() + make_interval(days => $2::int)
        WHERE token_hash = $1`,
      [tokenHash, SESSION_TTL_DAYS],
    );
  }

  return {
    token,
    user: {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
    },
  };
}

/** `authenticate`, but a missing/invalid token is the contract's 401. */
export async function requireUser(pool: Pool, req: IncomingMessage): Promise<Auth> {
  const auth = await authenticate(pool, req);
  if (!auth) throw new HttpError(401, "unauthorized");
  return auth;
}

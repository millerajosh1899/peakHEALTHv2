import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { App } from "../http.ts";
import { HttpError, readJson, sendJson, sendNoContent } from "../http.ts";
import { createSession, destroySession, requireUser } from "../auth.ts";
import { hashPassword, verifyPassword } from "../passwords.ts";
import { LoginRateLimiter } from "../rate-limit.ts";

const limiter = new LoginRateLimiter();

/** Verifying against a real hash keeps "no such user" as slow as a wrong password. */
const DUMMY_HASH = hashPassword(randomUUID());

interface LoginBody {
  username?: unknown;
  password?: unknown;
}

export async function handleLogin(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const body = (await readJson(req)) as LoginBody | undefined;
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) throw new HttpError(400, "bad_request");

  const key = `${req.socket.remoteAddress ?? "unknown"}:${username.toLowerCase()}`;
  if (limiter.isLimited(key)) throw new HttpError(429, "rate_limited");

  const { rows } = await app.api.query<{
    id: string;
    username: string;
    display_name: string;
    password_hash: string;
  }>(
    `SELECT id, username, display_name, password_hash
       FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
    [username],
  );
  const user = rows[0];
  const valid = verifyPassword(password, user?.password_hash ?? DUMMY_HASH);

  if (!user || !valid) {
    limiter.recordFailure(key);
    throw new HttpError(401, "invalid_credentials");
  }

  limiter.clear(key);
  const token = await createSession(app.api, user.id);
  sendJson(req, res, 200, {
    token,
    user: { id: user.id, username: user.username, displayName: user.display_name },
  });
}

export async function handleLogout(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  await destroySession(app.api, auth.token);
  sendNoContent(req, res);
}

export async function handleMe(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  sendJson(req, res, 200, auth.user);
}

#!/usr/bin/env node
/**
 * Dev-only mock of the peakHEALTH home server (v3 brief §2 / Phase 1).
 *
 * Node built-ins only, no dependencies, never imported by the app. It exists so
 * the app can be developed and clicked through before Josh's real server is
 * live: every endpoint in the contract is implemented against in-memory state.
 *
 *   npm run mock:api
 *
 * Environment (all optional):
 *   PORT              listen port, default 8787
 *   MOCK_ORIGIN       extra allowed CORS origin (comma-separated for several)
 *   MOCK_COACH_ERROR  make POST /api/v1/coach fail with this error code
 *   MOCK_DAILY=1      seed one "daily check-in" message per user
 *   MOCK_DB_DOWN=1    report db:false from /healthz (database-down UI state)
 *
 * Everything is lost when the process exits; that is the point.
 */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 8787);
const COACH_DELAY_MS = 2_000;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const MAX_PUSH_CHANGES = 200;
const MAX_PULL_LIMIT = 1_000;
const DEFAULT_PULL_LIMIT = 500;
const TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 10;

const USER_JOSH = "7d1c1f0e-8d5a-4a1b-9c3e-2b6f4d8a1c01";
const USER_WIFE = "7d1c1f0e-8d5a-4a1b-9c3e-2b6f4d8a1c02";

/** The 13 synced tables, in the contract's push order. */
const SYNC_TABLES = [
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
];

const USERS = [
  {
    id: USER_JOSH,
    username: "josh",
    password: "devpassword123",
    displayName: "Josh",
  },
  {
    id: USER_WIFE,
    username: "wife",
    password: "devpassword123",
    displayName: "Wife",
  },
];

const AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const allowedOrigins = new Set(["http://localhost:3000"]);
if (process.env.MOCK_ORIGIN) {
  for (const origin of process.env.MOCK_ORIGIN.split(",")) {
    const trimmed = origin.trim();
    if (trimmed) allowedOrigins.add(trimmed);
  }
}

// ---------------------------------------------------------------------------
// In-memory state
// ---------------------------------------------------------------------------

/** token -> { userId, expiresAt } */
const sessions = new Map();
/** `${userId}:${table}` -> Map(rowId -> row) */
const tables = new Map();
/** Every accepted write, in order. `seq` is the pull cursor. */
const changeLog = [];
let sequence = 0;
/** userId -> { bytes, contentType, version } */
const avatars = new Map();
/** userId -> coach messages, oldest first */
const coachMessages = new Map();
/** username -> consecutive failed sign-ins */
const failedLogins = new Map();

function tableFor(userId, table) {
  const key = `${userId}:${table}`;
  let store = tables.get(key);
  if (!store) {
    store = new Map();
    tables.set(key, store);
  }
  return store;
}

function isLive(row) {
  return row.deleted_at === null || row.deleted_at === undefined;
}

function record(userId, table, row) {
  sequence += 1;
  changeLog.push({ seq: sequence, userId, table, row });
  return sequence;
}

function nowIso() {
  return new Date().toISOString();
}

function publicUser(user) {
  return { id: user.id, username: user.username, displayName: user.displayName };
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function corsHeaders(req) {
  const origin = req.headers.origin;
  const headers = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "86400",
  };
  if (origin && allowedOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function sendJson(req, res, status, body) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    ...corsHeaders(req),
    ...(payload ? { "content-type": "application/json" } : {}),
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendError(req, res, status, code) {
  sendJson(req, res, status, { error: code });
}

function sendNoContent(req, res) {
  res.writeHead(204, corsHeaders(req));
  res.end();
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("too_large");
      error.code = "too_large";
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const raw = await readBody(req);
  if (raw.length === 0) return undefined;
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    const error = new Error("bad_request");
    error.code = "bad_request";
    throw error;
  }
}

/** Resolve the bearer token to a user, or null. */
function authenticate(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  const user = USERS.find((candidate) => candidate.id === session.userId);
  return user ?? null;
}

// ---------------------------------------------------------------------------
// Endpoint handlers
// ---------------------------------------------------------------------------

function handleHealth(req, res) {
  sendJson(req, res, 200, {
    ok: true,
    db: process.env.MOCK_DB_DOWN !== "1",
    version: "1.0.0",
  });
}

async function handleLogin(req, res) {
  const body = await readJsonBody(req);
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) {
    sendError(req, res, 400, "bad_request");
    return;
  }

  if ((failedLogins.get(username) ?? 0) >= MAX_FAILED_LOGINS) {
    sendError(req, res, 429, "rate_limited");
    return;
  }

  const user = USERS.find(
    (candidate) => candidate.username.toLowerCase() === username.toLowerCase(),
  );
  if (!user || user.password !== password) {
    failedLogins.set(username, (failedLogins.get(username) ?? 0) + 1);
    sendError(req, res, 401, "invalid_credentials");
    return;
  }

  failedLogins.delete(username);
  const token = randomUUID();
  sessions.set(token, { userId: user.id, expiresAt: Date.now() + TOKEN_TTL_MS });
  sendJson(req, res, 200, { token, user: publicUser(user) });
}

function handleLogout(req, res) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  sessions.delete(token);
  sendNoContent(req, res);
}

function handleMe(req, res) {
  const user = authenticate(req);
  if (!user) {
    sendError(req, res, 401, "unauthorized");
    return;
  }
  sendJson(req, res, 200, publicUser(user));
}

async function handlePush(req, res) {
  const user = authenticate(req);
  if (!user) {
    sendError(req, res, 401, "unauthorized");
    return;
  }

  const body = await readJsonBody(req);
  const changes = body?.changes;
  if (!Array.isArray(changes)) {
    sendError(req, res, 400, "bad_request");
    return;
  }
  if (changes.length > MAX_PUSH_CHANGES) {
    sendError(req, res, 413, "too_large");
    return;
  }

  // Validate the whole batch before writing anything.
  for (const change of changes) {
    const valid =
      typeof change === "object" &&
      change !== null &&
      typeof change.table === "string" &&
      SYNC_TABLES.includes(change.table) &&
      typeof change.row === "object" &&
      change.row !== null &&
      typeof change.row.id === "string" &&
      typeof change.row.updated_at === "string";
    if (!valid) {
      sendError(req, res, 400, "bad_request");
      return;
    }
  }

  const accepted = [];
  const stale = [];
  const rejected = [];

  for (const change of changes) {
    const { table } = change;
    // The server always uses the token's user, never the row's `user_id`.
    const row = { ...change.row, user_id: user.id };
    const store = tableFor(user.id, table);
    const existing = store.get(row.id);

    if (existing && existing.updated_at > row.updated_at) {
      stale.push(row.id);
      continue;
    }

    // One live gym per case-insensitive name — the contract's example of a
    // row-level rejection.
    if (table === "gyms" && isLive(row)) {
      const clash = [...store.values()].find(
        (other) =>
          other.id !== row.id &&
          isLive(other) &&
          String(other.name).toLowerCase() === String(row.name).toLowerCase(),
      );
      if (clash) {
        rejected.push({
          id: row.id,
          table,
          reason: `A gym named "${row.name}" already exists.`,
        });
        continue;
      }
    }

    store.set(row.id, row);
    record(user.id, table, row);
    accepted.push(row.id);
  }

  sendJson(req, res, 200, { accepted, stale, rejected });
}

function parseInteger(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function handlePull(req, res, url) {
  const user = authenticate(req);
  if (!user) {
    sendError(req, res, 401, "unauthorized");
    return;
  }

  const cursor = Math.max(0, parseInteger(url.searchParams.get("cursor"), 0));
  const limit = Math.min(
    MAX_PULL_LIMIT,
    Math.max(1, parseInteger(url.searchParams.get("limit"), DEFAULT_PULL_LIMIT)),
  );

  const pending = changeLog.filter((entry) => entry.userId === user.id && entry.seq > cursor);
  const page = pending.slice(0, limit);
  const nextCursor = page.length > 0 ? page[page.length - 1].seq : cursor;

  sendJson(req, res, 200, {
    changes: page.map((entry) => ({ table: entry.table, row: entry.row })),
    nextCursor,
    hasMore: pending.length > page.length,
  });
}

async function handleAvatar(req, res, method) {
  const user = authenticate(req);
  if (!user) {
    sendError(req, res, 401, "unauthorized");
    return;
  }

  if (method === "GET") {
    const avatar = avatars.get(user.id);
    if (!avatar) {
      sendError(req, res, 404, "not_found");
      return;
    }
    res.writeHead(200, {
      ...corsHeaders(req),
      "content-type": avatar.contentType,
      "content-length": avatar.bytes.length,
      "cache-control": "no-store",
    });
    res.end(avatar.bytes);
    return;
  }

  if (method === "DELETE") {
    avatars.delete(user.id);
    sendNoContent(req, res);
    return;
  }

  const contentType = String(req.headers["content-type"] ?? "").split(";")[0].trim();
  if (!AVATAR_TYPES.has(contentType)) {
    sendError(req, res, 400, "bad_image");
    return;
  }

  let bytes;
  try {
    bytes = await readBody(req);
  } catch {
    sendError(req, res, 413, "too_large");
    return;
  }
  if (bytes.length === 0) {
    sendError(req, res, 400, "bad_image");
    return;
  }
  if (bytes.length > AVATAR_MAX_BYTES) {
    sendError(req, res, 413, "too_large");
    return;
  }

  const version = Date.now();
  avatars.set(user.id, { bytes, contentType, version });
  sendJson(req, res, 200, { avatarVersion: version });
}

const COACH_ERROR_STATUS = {
  bad_request: 400,
  busy: 429,
  daily_limit: 429,
  rate_limited: 429,
  coach_failed: 502,
  coach_unavailable: 503,
  coach_timeout: 504,
};

function messagesFor(userId) {
  let messages = coachMessages.get(userId);
  if (!messages) {
    messages = [];
    coachMessages.set(userId, messages);
  }
  if (process.env.MOCK_DAILY === "1" && !messages.some((m) => m.kind === "daily")) {
    messages.push({
      id: randomUUID(),
      kind: "daily",
      question: "Morning check-in",
      answer:
        "Morning. Two sessions logged this week — keep the same working weights and add one rep on your top set.",
      error: null,
      createdAt: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
    });
  }
  return messages;
}

function coachAnswer(userId) {
  const workouts = [...tableFor(userId, "workouts").values()].filter(isLive).length;
  const sets = [...tableFor(userId, "sets").values()].filter(isLive).length;
  return (
    `You have pushed ${workouts} workout${workouts === 1 ? "" : "s"} and ${sets} ` +
    `set${sets === 1 ? "" : "s"} to this server. ` +
    "This is the dev mock's canned answer: keep the same working weights next " +
    "session and add one rep on your top set before adding weight."
  );
}

async function handleCoach(req, res) {
  const user = authenticate(req);
  if (!user) {
    sendError(req, res, 401, "unauthorized");
    return;
  }

  const body = await readJsonBody(req);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (question.length < 1 || question.length > 1000) {
    sendError(req, res, 400, "bad_request");
    return;
  }
  const history = body?.history;
  if (history !== undefined) {
    const valid =
      Array.isArray(history) &&
      history.length <= 6 &&
      history.every(
        (turn) =>
          typeof turn === "object" &&
          turn !== null &&
          (turn.role === "user" || turn.role === "coach") &&
          typeof turn.text === "string" &&
          turn.text.length <= 2000,
      );
    if (!valid) {
      sendError(req, res, 400, "bad_request");
      return;
    }
  }

  const forced = process.env.MOCK_COACH_ERROR;
  if (forced) {
    sendError(req, res, COACH_ERROR_STATUS[forced] ?? 502, forced);
    return;
  }

  // A real answer takes up to ~90 s; two seconds is enough to exercise the
  // loading state without making the manual check tedious.
  await new Promise((resolve) => setTimeout(resolve, COACH_DELAY_MS));

  const answer = coachAnswer(user.id);
  const message = {
    id: randomUUID(),
    kind: "question",
    question,
    answer,
    error: null,
    createdAt: nowIso(),
  };
  messagesFor(user.id).push(message);
  sendJson(req, res, 200, {
    id: message.id,
    answer: message.answer,
    createdAt: message.createdAt,
  });
}

function handleCoachMessages(req, res, url) {
  const user = authenticate(req);
  if (!user) {
    sendError(req, res, 401, "unauthorized");
    return;
  }
  const limit = Math.min(
    50,
    Math.max(1, parseInteger(url.searchParams.get("limit"), 20)),
  );
  const newestFirst = [...messagesFor(user.id)].reverse().slice(0, limit);
  sendJson(req, res, 200, newestFirst);
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

const server = createServer((req, res) => {
  void route(req, res);
});

async function route(req, res) {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  try {
    if (method === "OPTIONS") {
      res.writeHead(204, corsHeaders(req));
      res.end();
      return;
    }

    if (method === "GET" && url.pathname === "/healthz") return handleHealth(req, res);
    if (method === "POST" && url.pathname === "/api/v1/auth/login") return await handleLogin(req, res);
    if (method === "POST" && url.pathname === "/api/v1/auth/logout") return handleLogout(req, res);
    if (method === "GET" && url.pathname === "/api/v1/me") return handleMe(req, res);
    if (method === "POST" && url.pathname === "/api/v1/sync/push") return await handlePush(req, res);
    if (method === "GET" && url.pathname === "/api/v1/sync/pull") return handlePull(req, res, url);
    if (url.pathname === "/api/v1/avatar" && ["PUT", "GET", "DELETE"].includes(method)) {
      return await handleAvatar(req, res, method);
    }
    if (method === "POST" && url.pathname === "/api/v1/coach") return await handleCoach(req, res);
    if (method === "GET" && url.pathname === "/api/v1/coach/messages") {
      return handleCoachMessages(req, res, url);
    }

    sendError(req, res, 404, "not_found");
  } catch (error) {
    if (error?.code === "too_large") {
      sendError(req, res, 413, "too_large");
      return;
    }
    if (error?.code === "bad_request") {
      sendError(req, res, 400, "bad_request");
      return;
    }
    console.error("mock api error:", error);
    sendError(req, res, 500, "server_error");
  }
}

server.listen(PORT, () => {
  console.log(`peakHEALTH dev mock API listening on http://localhost:${PORT}`);
  console.log("  health:  http://localhost:" + PORT + "/healthz");
  console.log("  users:   josh / devpassword123   ·   wife / devpassword123");
  console.log(`  CORS:    ${[...allowedOrigins].join(", ")}`);
  console.log("  stop:    Ctrl+C");
});

// A forgotten mock is the usual reason a second one will not start, so say that
// instead of a bare EADDRINUSE stack trace.
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use — another mock server is probably running.`);
    console.error("Stop it, or start this one on another port: PORT=8788 npm run mock:api");
    process.exit(1);
  }
  throw error;
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}

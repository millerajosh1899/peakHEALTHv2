import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import type { Config } from "./env.ts";

/** The three pools and the config, handed to every route. */
export interface App {
  readonly config: Config;
  readonly admin: Pool;
  readonly api: Pool;
  readonly coach: Pool;
}

/**
 * An error with a status and one of the contract's error codes.
 *
 * Every response body is `{"error": "<code>"}`; anything the contract does not
 * name is a `500 {"error":"server_error"}`.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  /** Extra JSON fields sent beside `error` (for example `activeKind` on 409). */
  readonly extra: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message?: string, extra?: Record<string, unknown>) {
    super(message ?? code);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const MAX_JSON_BYTES = 8 * 1024 * 1024;

export async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number.parseInt(String(req.headers["content-length"] ?? ""), 10);
  if (Number.isFinite(declared) && declared > limit) {
    throw new HttpError(413, "too_large");
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) throw new HttpError(413, "too_large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req, MAX_JSON_BYTES);
  if (raw.length === 0) return undefined;
  try {
    return JSON.parse(raw.toString("utf8")) as unknown;
  } catch {
    throw new HttpError(400, "bad_request");
  }
}

export function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    ...corsHeaders(req),
    ...(payload ? { "content-type": "application/json; charset=utf-8" } : {}),
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    ...extraHeaders,
  });
  res.end(payload);
}

export function sendError(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  code: string,
): void {
  sendJson(req, res, status, { error: code });
}

export function sendNoContent(req: IncomingMessage, res: ServerResponse): void {
  res.writeHead(204, corsHeaders(req));
  res.end();
}

/** Exact-origin matching only; the app sends `credentials: 'omit'`. */
export function isOriginAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  return typeof origin === "string" && allowed.includes(origin);
}

function corsHeaders(req: IncomingMessage): Record<string, string> {
  const allowed = currentCorsOrigins();
  const origin = req.headers.origin;
  const headers: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "86400",
  };
  if (isOriginAllowed(origin, allowed)) {
    headers["Access-Control-Allow-Origin"] = origin as string;
  }
  return headers;
}

/**
 * The allowed origins, set once at boot.
 *
 * A module-level value keeps the origin list out of every handler's signature;
 * it is written exactly once, before the listener starts.
 */
let corsOrigins: readonly string[] = ["http://localhost:3000"];

export function configureCors(origins: readonly string[]): void {
  corsOrigins = origins;
}

function currentCorsOrigins(): readonly string[] {
  return corsOrigins;
}

/** Method/path dispatch with the error mapping the contract requires. */
export async function runRoute(
  handler: () => Promise<void>,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    await handler();
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(req, res, error.status, { error: error.code, ...(error.extra ?? {}) });
      return;
    }
    console.error("[api] unhandled error:", error);
    sendError(req, res, 500, "server_error");
  }
}

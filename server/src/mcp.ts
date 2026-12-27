import { randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { App } from "./http.ts";
import { HttpError, MAX_JSON_BYTES, readBody } from "./http.ts";
import { SERVER_VERSION } from "./env.ts";
import { hashToken, secretEquals } from "./passwords.ts";
import { TOOLS, ToolInputError, runTool } from "./tools.ts";
import { todayInTimeZone } from "./time.ts";
import { handlePlannerDebug } from "./routes/planner.ts";

/**
 * The coach MCP server (port 8081, path `/mcp`).
 *
 * n8n's MCP Client Tool speaks Streamable HTTP: JSON-RPC 2.0 over POST, with
 * `initialize` → `notifications/initialized` → `tools/list` → `tools/call`. There
 * are no server-initiated messages, so GET returns 405 and every request is
 * answered with a plain JSON body.
 */

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

interface JsonRpcMessage {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface JsonRpcErrorBody {
  code: number;
  message: string;
}

function rpcResult(id: unknown, result: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function sendRpc(
  res: ServerResponse,
  status: number,
  body: unknown,
  sessionId: string | null,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    ...(sessionId ? { "mcp-session-id": sessionId } : {}),
  });
  res.end(payload);
}

function authorized(app: App, req: IncomingMessage): boolean {
  const expected = app.config.mcpBearerToken;
  if (!expected) return false;
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  return secretEquals(header.slice("Bearer ".length).trim(), expected);
}

/** `session_token` -> user id, using the read-only coach connection. */
async function resolveUserId(app: App, token: string): Promise<string | null> {
  if (!token) return null;
  const { rows } = await app.coach.query<{ user_id: string }>(
    `SELECT user_id FROM sessions
      WHERE token_hash = $1 AND expires_at > NOW() LIMIT 1`,
    [hashToken(token)],
  );
  return rows[0]?.user_id ?? null;
}

function toolError(message: string): Record<string, unknown> {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function handleToolCall(
  app: App,
  id: unknown,
  params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const name = typeof params.name === "string" ? params.name : "";
  const args =
    typeof params.arguments === "object" && params.arguments !== null
      ? (params.arguments as Record<string, unknown>)
      : {};

  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (!tool) return rpcError(id, -32602, `Unknown tool "${name}".`);

  const sessionToken = typeof args.session_token === "string" ? args.session_token : "";
  if (!sessionToken) {
    return rpcResult(id, toolError("session_token is required for every tool call."));
  }

  const userId = await resolveUserId(app, sessionToken);
  if (!userId) {
    return rpcResult(
      id,
      toolError("The session token is invalid or has expired. Sign in to the app again."),
    );
  }

  try {
    const data = await runTool(
      app.coach,
      userId,
      name,
      args,
      todayInTimeZone(app.config.timezone),
    );
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      isError: false,
    });
  } catch (error) {
    if (error instanceof ToolInputError) {
      return rpcResult(id, toolError(error.message));
    }
    console.error(`[mcp] tool ${name} failed:`, error);
    return rpcResult(id, toolError("The tool failed to run. Try again later."));
  }
}

async function handleMessage(
  app: App,
  message: unknown,
  sessionId: string | null,
): Promise<Record<string, unknown> | null> {
  if (typeof message !== "object" || message === null || Array.isArray(message)) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const request = message as JsonRpcMessage;
  if (request.jsonrpc !== "2.0" || typeof request.method !== "string") {
    return rpcError(request.id ?? null, -32600, "Invalid Request");
  }

  const isNotification = !("id" in request) || request.id === undefined;
  if (isNotification) {
    // `notifications/initialized` and friends need no response.
    return null;
  }

  const id = request.id;
  const params =
    typeof request.params === "object" && request.params !== null
      ? (request.params as Record<string, unknown>)
      : {};

  switch (request.method) {
    case "initialize": {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "peakhealth-coach", version: SERVER_VERSION },
        instructions:
          "Read-only training data for one peakHEALTH athlete. Pass the athlete's session_token to every tool. " +
          "Start with get_athlete_context, then pull specifics as needed. Never invent numbers that the tools did not return.",
      });
    }

    case "ping":
      return rpcResult(id, {});

    case "tools/list":
      return rpcResult(id, {
        tools: TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      });

    case "tools/call":
      return handleToolCall(app, id, params);

    default:
      return rpcError(id, -32601, `Method not found: ${request.method}`);
  }
}

async function handlePost(app: App, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!authorized(app, req)) {
    res.writeHead(401, {
      "content-type": "application/json; charset=utf-8",
      "www-authenticate": "Bearer",
    });
    res.end(
      JSON.stringify(rpcError(null, -32001, "Missing or invalid MCP bearer token.")),
    );
    return;
  }

  let raw: Buffer;
  try {
    raw = await readBody(req, MAX_JSON_BYTES);
  } catch {
    sendRpc(res, 413, rpcError(null, -32600, "Request body too large."), null);
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    sendRpc(res, 400, rpcError(null, -32700, "Parse error"), null);
    return;
  }

  const sessionId = randomUUID();
  const headerSession = req.headers["mcp-session-id"];
  const effectiveSession =
    typeof headerSession === "string" && headerSession ? headerSession : sessionId;

  if (Array.isArray(parsed)) {
    const results: unknown[] = [];
    for (const message of parsed) {
      const result = await handleMessage(app, message, effectiveSession);
      if (result) results.push(result);
    }
    if (results.length === 0) {
      res.writeHead(202, { "mcp-session-id": effectiveSession });
      res.end();
      return;
    }
    sendRpc(res, 200, results, effectiveSession);
    return;
  }

  const result = await handleMessage(app, parsed, effectiveSession);
  if (result === null) {
    res.writeHead(202, { "mcp-session-id": effectiveSession });
    res.end();
    return;
  }
  sendRpc(res, 200, result, effectiveSession);
}

export function createMcpServer(app: App): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const method = (req.method ?? "GET").toUpperCase();

    if (url.pathname === "/internal/planner/debug") {
      if (method !== "POST") {
        res.writeHead(405, { allow: "POST", "content-type": "application/json" });
        res.end(JSON.stringify(rpcError(null, -32000, "Use POST /internal/planner/debug")));
        return;
      }
      void handlePlannerDebug(app, req, res).catch((error: unknown) => {
        if (res.headersSent) {
          res.end();
          return;
        }
        if (error instanceof HttpError) {
          res.writeHead(error.status, { "content-type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ error: error.code, ...(error.extra ?? {}) }));
          return;
        }
        console.error("[planner] debug endpoint error:", error);
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "server_error" }));
      });
      return;
    }

    if (url.pathname !== "/mcp") {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify(rpcError(null, -32601, "Not found")));
      return;
    }

    if (method === "POST") {
      void handlePost(app, req, res).catch((error: unknown) => {
        console.error("[mcp] unhandled error:", error);
        if (!res.headersSent) {
          sendRpc(res, 500, rpcError(null, -32603, "Internal error"), null);
        } else {
          res.end();
        }
      });
      return;
    }

    if (method === "GET") {
      // No server-initiated messages: the streamable HTTP spec allows 405 here.
      res.writeHead(405, { allow: "POST, DELETE", "content-type": "application/json" });
      res.end(JSON.stringify(rpcError(null, -32000, "Use POST /mcp")));
      return;
    }

    if (method === "DELETE") {
      res.writeHead(204);
      res.end();
      return;
    }

    res.writeHead(405, { allow: "POST, DELETE" });
    res.end();
  });
}

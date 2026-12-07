import { createServer, type Server } from "node:http";
import type { App } from "./http.ts";
import { runRoute, sendError, sendJson, sendNoContent } from "./http.ts";
import { pingDatabase } from "./db.ts";
import { SERVER_VERSION } from "./env.ts";
import { handleLogin, handleLogout, handleMe } from "./routes/auth.ts";
import { handlePush, handlePull } from "./routes/sync.ts";
import { handleAvatar } from "./routes/avatar.ts";
import {
  handleCoach,
  handleCoachMessages,
  handleDailySummary,
} from "./routes/coach.ts";

/** The app-facing REST API. Every path here is in `docs/v3/API_CONTRACT.md`. */
export function createRestServer(app: App): Server {
  return createServer((req, res) => {
    void runRoute(async () => {
      const method = (req.method ?? "GET").toUpperCase();
      const url = new URL(req.url ?? "/", "http://localhost");

      if (method === "OPTIONS") {
        sendNoContent(req, res);
        return;
      }

      if (method === "GET" && url.pathname === "/healthz") {
        sendJson(req, res, 200, {
          ok: true,
          db: await pingDatabase(app.api),
          version: SERVER_VERSION,
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/auth/login") {
        await handleLogin(app, req, res);
        return;
      }
      if (method === "POST" && url.pathname === "/api/v1/auth/logout") {
        await handleLogout(app, req, res);
        return;
      }
      if (method === "GET" && url.pathname === "/api/v1/me") {
        await handleMe(app, req, res);
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/sync/push") {
        await handlePush(app, req, res);
        return;
      }
      if (method === "GET" && url.pathname === "/api/v1/sync/pull") {
        await handlePull(app, req, res, url);
        return;
      }

      if (url.pathname === "/api/v1/avatar" && ["GET", "PUT", "DELETE"].includes(method)) {
        await handleAvatar(app, req, res, method);
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/coach") {
        await handleCoach(app, req, res);
        return;
      }
      if (method === "GET" && url.pathname === "/api/v1/coach/messages") {
        await handleCoachMessages(app, req, res, url);
        return;
      }

      if (method === "POST" && url.pathname === "/internal/daily-summary/run") {
        await handleDailySummary(app, req, res);
        return;
      }

      sendError(req, res, 404, "not_found");
    }, req, res);
  });
}

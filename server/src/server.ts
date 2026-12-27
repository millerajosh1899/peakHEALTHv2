import type { Server } from "node:http";
import { loadConfig } from "./env.ts";
import { configureCors } from "./http.ts";
import { createPool } from "./db.ts";
import { startMigrations } from "./migrate.ts";
import { createRestServer } from "./rest.ts";
import { createMcpServer } from "./mcp.ts";
import { COACH_TIMEOUT_MS, configureAiLock } from "./ai/aiLock.ts";

function listen(server: Server, port: number, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.off("listening", onListening);
      reject(
        error.code === "EADDRINUSE"
          ? new Error(`${label} port ${port} is already in use`)
          : error,
      );
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "0.0.0.0");
  });
}

async function main(): Promise<void> {
  const config = loadConfig();
  configureCors(config.corsOrigins);
  configureAiLock(Math.max(COACH_TIMEOUT_MS, config.plannerAiTimeoutMs) + 15_000);

  const admin = createPool(config.adminUrl, 5);
  const api = createPool(config.apiUrl, 10);
  const coach = createPool(config.coachUrl, 5);

  // Non-blocking: compose may start this container before Postgres is ready, and
  // /healthz reports `db:false` until the schema is in place.
  const migrations = startMigrations(admin);

  const app = { config, admin, api, coach };
  const rest = createRestServer(app);
  const mcp = createMcpServer(app);

  await listen(rest, config.port, "REST API");
  await listen(mcp, config.mcpPort, "MCP");

  console.log(`[api] REST listening on :${config.port}`);
  console.log(`[mcp] coach MCP listening on :${config.mcpPort}/mcp`);
  console.log(`[api] CORS origins: ${config.corsOrigins.join(", ")}`);
  if (!config.n8nCoachWebhookUrl) {
    console.warn(
      "[coach] N8N_COACH_WEBHOOK_URL is not set: POST /api/v1/coach answers 503 coach_unavailable",
    );
  }
  if (!config.mcpBearerToken) {
    console.warn("[mcp] MCP_BEARER_TOKEN is not set: /mcp refuses every request");
  }
  if (!config.internalSecret) {
    console.warn("[api] INTERNAL_SECRET is not set: /internal/* refuses every request");
  }
  if (config.plannerEnabled) {
    if (config.plannerAiEnabled && !config.n8nPlannerWebhookUrl) {
      console.warn(
        "[planner] PLANNER_AI_ENABLED is true but N8N_PLANNER_WEBHOOK_URL is not set: plans will use the engine fallback",
      );
    }
    if (config.plannerAiEnabled && !config.n8nWebhookSecret) {
      console.warn("[planner] N8N_WEBHOOK_SECRET is not set: n8n will not receive X-Webhook-Secret");
    }
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[api] ${signal} received, shutting down`);
    migrations.stop();
    rest.close();
    mcp.close();
    await Promise.allSettled([admin.end(), api.end(), coach.end()]);
    process.exit(0);
  };

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => void shutdown(signal));
  }
}

main().catch((error: unknown) => {
  console.error(
    "[api] failed to start:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});

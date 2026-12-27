/**
 * Environment configuration (see `server/README.md` for the table).
 *
 * Everything is read once at boot. Missing required values fail fast with a
 * message that names the variable; optional ones fall back to the defaults the
 * implementation guide documents, and features that cannot work without them
 * (the coach webhook, for example) report `503` instead of taking the server
 * down.
 */

export const SERVER_VERSION = "1.0.0";

export interface Config {
  /** REST API port; the app talks to this one. */
  readonly port: number;
  /** Internal MCP port; only n8n needs it. */
  readonly mcpPort: number;
  /** Migrations + CLI user management. */
  readonly adminUrl: string;
  /** Normal REST queries (role `ph_api`). */
  readonly apiUrl: string;
  /** Read-only coach queries (role `ph_coach_ro`). */
  readonly coachUrl: string;
  /** n8n coach workflow; `null` disables the coach with `coach_unavailable`. */
  readonly n8nCoachWebhookUrl: string | null;
  /** Sent to n8n as `X-Webhook-Secret`, and checked on `/internal/*`. */
  readonly n8nWebhookSecret: string;
  /** Bearer token for the MCP endpoint. */
  readonly mcpBearerToken: string;
  /** `Authorization: Bearer` or `X-Internal-Secret` for `/internal/*`. */
  readonly internalSecret: string;
  /** Exact allowed origins (never a wildcard; requests use `credentials: omit`). */
  readonly corsOrigins: readonly string[];
  readonly avatarDir: string;
  readonly coachDailyLimit: number;
  readonly timezone: string;
  /** Master switch for every planner route. */
  readonly plannerEnabled: boolean;
  /** When false, plans are always built by the engine and never call n8n. */
  readonly plannerAiEnabled: boolean;
  /** Planner workflow URL; missing while AI is on means "use the engine". */
  readonly n8nPlannerWebhookUrl: string | null;
  readonly plannerDailyLimit: number;
  readonly plannerAiTimeoutMs: number;
}

function read(env: NodeJS.ProcessEnv, name: string): string {
  return (env[name] ?? "").trim();
}

function readPort(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = read(env, name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`${name} must be a TCP port, got "${raw}"`);
  }
  return parsed;
}

function readBool(env: NodeJS.ProcessEnv, name: string): boolean {
  const raw = read(env, name).toLowerCase();
  return raw === "true" || raw === "1";
}

function readPositiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = read(env, name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return parsed;
}

/** `DATABASE_URL_ADMIN` on its own, for the CLI (which never serves HTTP). */
export function loadAdminDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = read(env, "DATABASE_URL_ADMIN");
  if (!url) {
    throw new Error(
      "DATABASE_URL_ADMIN is required (postgres://user:pass@host:5432/peakhealth). " +
        "See server/README.md.",
    );
  }
  return url;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const adminUrl = loadAdminDatabaseUrl(env);
  const apiUrl = read(env, "DATABASE_URL_API") || adminUrl;
  const coachUrl = read(env, "DATABASE_URL_COACH") || apiUrl;

  const timezone = read(env, "APP_TIMEZONE") || "America/New_York";
  if (!isValidTimeZone(timezone)) {
    throw new Error(`APP_TIMEZONE is not a valid IANA time zone: "${timezone}"`);
  }

  const corsOrigins = (read(env, "CORS_ORIGINS") || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    port: readPort(env, "PORT", 8080),
    mcpPort: readPort(env, "MCP_PORT", 8081),
    adminUrl,
    apiUrl,
    coachUrl,
    n8nCoachWebhookUrl: read(env, "N8N_COACH_WEBHOOK_URL") || null,
    n8nWebhookSecret: read(env, "N8N_WEBHOOK_SECRET"),
    mcpBearerToken: read(env, "MCP_BEARER_TOKEN"),
    internalSecret: read(env, "INTERNAL_SECRET"),
    corsOrigins,
    avatarDir: read(env, "AVATAR_DIR") || "/data/avatars",
    coachDailyLimit: readPositiveInt(env, "COACH_DAILY_LIMIT", 30),
    timezone,
    plannerEnabled: readBool(env, "PLANNER_ENABLED"),
    plannerAiEnabled: readBool(env, "PLANNER_AI_ENABLED"),
    n8nPlannerWebhookUrl: read(env, "N8N_PLANNER_WEBHOOK_URL") || null,
    plannerDailyLimit: readPositiveInt(env, "PLANNER_DAILY_LIMIT", 5),
    plannerAiTimeoutMs: readPositiveInt(env, "PLANNER_AI_TIMEOUT_MS", 45000),
  };
}

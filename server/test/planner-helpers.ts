import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import type { Config } from "../src/env.ts";
import type { App } from "../src/http.ts";
import {
  fixtureAthletes,
  type FixtureAthlete,
} from "../src/planner/__fixtures__/athletes.ts";

/** Shared fakes for the planner route and MCP tool tests. No database is used. */

export interface QueryResult {
  rows: unknown[];
  rowCount?: number;
}

export type QueryHandler = (sql: string, params: unknown[]) => QueryResult;

export class FakePool {
  queries: Array<{ sql: string; params: unknown[] }> = [];
  private readonly handler: QueryHandler;

  constructor(handler: QueryHandler) {
    this.handler = handler;
  }

  async query(sql: string, params: unknown[] = []): Promise<QueryResult> {
    this.queries.push({ sql, params });
    return this.handler(sql, params);
  }

  async connect(): Promise<{
    query: (sql: string, params?: unknown[]) => Promise<QueryResult>;
    release: () => void;
  }> {
    return {
      query: (sql: string, params: unknown[] = []) => this.query(sql, params),
      release: () => undefined,
    };
  }

  async end(): Promise<void> {
    return undefined;
  }

  asPool(): Pool {
    return this as unknown as Pool;
  }
}

export class FakeRes {
  status = 0;
  body: unknown = undefined;
  headers: Record<string, string | number> = {};
  headersSent = false;
  writableEnded = false;

  writeHead(status: number, headers?: Record<string, string | number>): this {
    this.status = status;
    this.headers = headers ?? {};
    this.headersSent = true;
    return this;
  }

  end(payload?: string): void {
    if (typeof payload === "string" && payload.length > 0) {
      this.body = JSON.parse(payload) as unknown;
    }
    this.writableEnded = true;
  }

  asResponse(): ServerResponse {
    return this as unknown as ServerResponse;
  }
}

export function makeReq(options: {
  method?: string;
  url?: string;
  body?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
} = {}): IncomingMessage {
  const text = options.body === undefined ? "" : JSON.stringify(options.body);
  const stream = Readable.from(text ? [Buffer.from(text)] : []);
  const req = stream as unknown as IncomingMessage & {
    method?: string;
    url?: string;
    headers: Record<string, string | undefined>;
  };
  req.method = options.method ?? "POST";
  req.url = options.url ?? "/";
  const headers: Record<string, string | undefined> = { ...(options.headers ?? {}) };
  if (options.token !== null) headers.authorization = `Bearer ${options.token ?? "test-token"}`;
  req.headers = headers;
  return req;
}

/** SQL-shaped rows for one fixture athlete (matches `loadPlannerData` queries). */
export function exerciseRows(athlete: FixtureAthlete): Array<{
  id: string;
  name: string;
  equipment_id: string | null;
}> {
  return athlete.exercises.map((exercise) => ({
    id: exercise.exerciseId,
    name: exercise.name,
    equipment_id: null,
  }));
}

export function historyRows(athlete: FixtureAthlete): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const session of athlete.history) {
    for (const exercise of session.exercises) {
      for (const set of exercise.sets) {
        rows.push({
          workout_id: session.workoutId,
          started_at: session.date,
          ended_at: null,
          duration_seconds:
            session.durationMinutes === null ? null : Math.round(session.durationMinutes * 60),
          exercise_id: exercise.exerciseId,
          weight: set.weight,
          reps: set.reps,
          completed: set.completed,
          set_type_name: set.setTypeName ?? null,
          counts_for_prs: set.countsForPrs ?? null,
        });
      }
    }
  }
  return rows;
}

export function fixtureAthlete(name: keyof ReturnType<typeof fixtureAthletes>, today = "2026-12-08"): FixtureAthlete {
  return fixtureAthletes(today)[name]!;
}

export function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 8080,
    mcpPort: 8081,
    adminUrl: "postgres://user:pass@localhost:5432/peakhealth",
    apiUrl: "postgres://api:pass@localhost:5432/peakhealth",
    coachUrl: "postgres://coach:pass@localhost:5432/peakhealth",
    n8nCoachWebhookUrl: "http://n8n.test/webhook/coach",
    n8nWebhookSecret: "webhook-secret",
    mcpBearerToken: "mcp-token",
    internalSecret: "internal-secret",
    corsOrigins: ["http://localhost:3000"],
    avatarDir: "/tmp/avatars",
    coachDailyLimit: 30,
    timezone: "UTC",
    plannerEnabled: true,
    plannerAiEnabled: false,
    n8nPlannerWebhookUrl: "http://n8n.test/webhook/planner",
    plannerDailyLimit: 5,
    plannerAiTimeoutMs: 45_000,
    ...overrides,
  };
}

export interface RouteOptions {
  userId?: string;
  config?: Partial<Config>;
  plansToday?: number;
  completedWorkouts?: number;
  athlete?: FixtureAthlete;
  profileUnit?: string;
  coachQuestionsToday?: number;
  listRows?: unknown[];
  getPlanRows?: unknown[];
  statusRows?: unknown[];
  debugUser?: { id: string } | null;
}

export function makeRouteHandler(options: RouteOptions = {}): QueryHandler {
  const athlete = options.athlete ?? fixtureAthlete("beginner");
  const userId = options.userId ?? "user-1";

  return (sql, params) => {
    const text = sql.replace(/\s+/g, " ").trim();
    if (text.includes("LOWER(username)")) {
      return { rows: options.debugUser ? [options.debugUser] : [] };
    }
    if (text.includes("FROM sessions s")) {
      return {
        rows: [
          {
            user_id: userId,
            expires_at: new Date(Date.now() + 190 * 86_400_000),
            username: "josh",
            display_name: "Test User",
          },
        ],
      };
    }
    if (text.startsWith("UPDATE sessions")) return { rows: [] };
    if (text.includes("FROM profiles")) {
      return {
        rows: [
          {
            weight_unit:
              options.profileUnit ?? (athlete.weightUnit === "kg" ? "kg" : "lbs"),
          },
        ],
      };
    }
    if (text.includes("SELECT display_name FROM users")) {
      return { rows: [{ display_name: athlete.displayName }] };
    }
    if (text.includes("FROM coach_messages") && text.includes("COUNT(*)")) {
      return { rows: [{ count: options.coachQuestionsToday ?? 0 }] };
    }
    if (text.startsWith("INSERT INTO coach_messages")) {
      return { rows: [{ created_at: new Date() }] };
    }
    if (text.includes("FROM workout_plans") && text.includes("COUNT(*)") && !text.includes("wp.")) {
      return { rows: [{ count: options.plansToday ?? 0 }] };
    }
    if (text.includes("FROM workout_plans wp")) return { rows: options.listRows ?? [] };
    if (text.includes("FROM workouts") && text.includes("COUNT(*)") && !text.includes("JOIN")) {
      return { rows: [{ count: options.completedWorkouts ?? 1 }] };
    }
    if (text.includes("FROM exercises")) return { rows: exerciseRows(athlete) };
    if (text.includes("FROM equipment")) return { rows: [] };
    if (text.includes("FROM workouts w")) return { rows: historyRows(athlete) };
    if (text.startsWith("INSERT INTO workout_plans")) return { rows: [] };
    if (text.includes("SELECT plan FROM workout_plans")) {
      return { rows: options.getPlanRows ?? [] };
    }
    if (text.startsWith("UPDATE workout_plans")) {
      return { rows: options.statusRows ?? [] };
    }
    if (text.includes("FROM coach_messages")) {
      return { rows: [{ id: "m1", kind: "question", question: "q", answer: "a", error: null, created_at: new Date() }] };
    }
    void params;
    throw new Error(`Unexpected SQL in fake pool: ${text}`);
  };
}

export interface RouteEnv {
  app: App;
  config: Config;
  api: FakePool;
  admin: FakePool;
}

export function makeRouteApp(options: RouteOptions = {}): RouteEnv {
  const handler = makeRouteHandler(options);
  const api = new FakePool(handler);
  const admin = new FakePool(handler);
  const config = makeConfig(options.config ?? {});
  const app: App = {
    config,
    admin: admin.asPool(),
    api: api.asPool(),
    coach: api.asPool(),
  };
  return { app, config, api, admin };
}

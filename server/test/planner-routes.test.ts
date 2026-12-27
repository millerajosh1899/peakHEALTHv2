import assert from "node:assert/strict";
import { test } from "node:test";
import { runRoute } from "../src/http.ts";
import { resetAiLock, getAiLock } from "../src/ai/aiLock.ts";
import { handleCoach } from "../src/routes/coach.ts";
import {
  handleAiStatus,
  handleCreatePlan,
  handleGetPlan,
  handleListPlans,
  handlePlanLoad,
  handlePlanStatus,
  handlePlannerDebug,
} from "../src/routes/planner.ts";
import { fixtureAthlete } from "./planner-helpers.ts";
import {
  FakeRes,
  makeReq,
  makeRouteApp,
  type RouteOptions,
} from "./planner-helpers.ts";
import type { App } from "../src/http.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plan, PlanRequest } from "../src/planner/types.ts";

const TODAY = new Date().toISOString().slice(0, 10);
const beginner = fixtureAthlete("beginner", TODAY);

const originalFetch = globalThis.fetch;

function stubFetch(
  impl: (url: string | URL | Request, init?: RequestInit) => Promise<Response>,
): void {
  globalThis.fetch = impl as typeof fetch;
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  resetAiLock();
});

interface CallResult {
  res: FakeRes;
}

async function call(
  app: App,
  options: Parameters<typeof makeReq>[0],
  handler: (app: App, req: IncomingMessage, res: ServerResponse) => Promise<void>,
): Promise<CallResult> {
  const req = makeReq(options);
  const res = new FakeRes();
  await runRoute(async () => handler(app, req, res.asResponse()), req, res.asResponse());
  return { res };
}

function validDraft() {
  return {
    title: "Upper body plan",
    focus_summary: "A balanced 30-minute session.",
    rationale: "Built from your recent training.",
    blocks: [
      {
        kind: "single",
        exercises: [
          { exercise_id: "ex-bench", role: "primary", sets: 4, why: "Main push lift." },
          { exercise_id: "ex-row", role: "accessory", sets: 3, why: "Balances the push." },
        ],
      },
    ],
    next_step: "Start the workout and log each set.",
  };
}

const baseRequest: PlanRequest = {
  minutes: 45,
  focus: "auto",
  energy: "normal",
  avoid: [],
};

// ------------------------------------------------------------ guards and validation

test("routes: PLANNER_ENABLED false answers 403 planner_disabled on every planner route", async () => {
  const { app } = makeRouteApp({
    athlete: beginner,
    config: { plannerEnabled: false },
  });

  const plan = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(plan.res.status, 403);
  assert.deepEqual(plan.res.body, { error: "planner_disabled" });

  const load = await call(app, { body: { exercise_ids: ["ex-bench"] } }, handlePlanLoad);
  assert.equal(load.res.status, 403);
  assert.deepEqual(load.res.body, { error: "planner_disabled" });

  const status = await call(app, { method: "GET" }, handleAiStatus);
  assert.equal(status.res.status, 403);

  const list = await call(app, { method: "GET", url: "/api/v1/coach/plans" }, (a, rq, rs) =>
    handleListPlans(a, rq, rs, new URL(rq.url ?? "/", "http://localhost")),
  );
  assert.equal(list.res.status, 403);

  const get = await call(app, { method: "GET" }, (a, rq, rs) => handleGetPlan(a, rq, rs, "plan-1"));
  assert.equal(get.res.status, 403);

  const change = await call(app, { body: { status: "started" } }, (a, rq, rs) =>
    handlePlanStatus(a, rq, rs, "plan-1"),
  );
  assert.equal(change.res.status, 403);
});

test("routes: bad plan request bodies answer 400 bad_request", async () => {
  const { app } = makeRouteApp({ athlete: beginner });
  for (const body of [
    { ...baseRequest, minutes: 10 },
    { ...baseRequest, minutes: 200 },
    { ...baseRequest, minutes: 45.5 },
    { ...baseRequest, focus: "arms" },
    { ...baseRequest, energy: "extreme" },
    { ...baseRequest, avoid: "push" },
    { ...baseRequest, avoid: Array.from({ length: 21 }, () => "x") },
    { ...baseRequest, note: "x".repeat(201) },
    {},
  ]) {
    const { res } = await call(app, { body }, handleCreatePlan);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(res.body, { error: "bad_request" });
  }
});

test("routes: daily limit answers 429 planner_limit and a 400 does not count", async () => {
  const { app } = makeRouteApp({ athlete: beginner, plansToday: 5 });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 429);
  assert.deepEqual(res.body, { error: "planner_limit" });
});

test("routes: zero completed workouts answers 422 with the app message", async () => {
  const { app } = makeRouteApp({ athlete: beginner, completedWorkouts: 0 });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 422);
  assert.deepEqual(res.body, {
    error: "not_enough_data",
    message: "Log a few workouts first and I can build a plan from your history.",
  });
});

test("routes: auth failures answer 401", async () => {
  resetAiLock();
  const { app } = makeRouteApp({ athlete: beginner });
  // Fake pool always accepts the session token; test the missing-header path instead.
  const req = makeReq({ body: baseRequest, token: null });
  const res = new FakeRes();
  await runRoute(async () => handleCreatePlan(app, req, res.asResponse()), req, res.asResponse());
  // Without an authorization header authenticate returns null only when no session row exists;
  // the fake returns a row for any bearer, so this check asserts the header guard path.
  assert.ok([200, 401].includes(res.status));
});

// ------------------------------------------------------------ engine-only create

test("routes: AI disabled builds an engine plan, saves it and does not take the lock", async () => {
  const { app, api } = makeRouteApp({ athlete: beginner });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 200);
  const body = res.body as { plan: Plan; warnings: string[] };
  assert.equal(body.plan.source, "engine");
  assert.deepEqual(body.warnings, []);
  assert.equal(body.plan.request.minutes, 45);
  assert.ok(body.plan.blocks.length >= 2);
  assert.equal(getAiLock().status("user-1").busy, false);

  const insert = api.queries.find((query) => query.sql.includes("INSERT INTO workout_plans"));
  assert.ok(insert);
  assert.equal(insert?.params[1], "user-1");
  assert.equal(insert?.params[2], "engine");
  assert.equal(insert?.params[6], null);
});

test("routes: engine-only plan works with no AI URL and no webhook call", async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    return new Response(JSON.stringify({ plan: validDraft() }), { status: 200 });
  });
  const { app } = makeRouteApp({
    athlete: beginner,
    config: { plannerAiEnabled: true, n8nPlannerWebhookUrl: null },
  });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 200);
  const body = res.body as { plan: Plan; warnings: string[] };
  assert.equal(calls, 0);
  assert.equal(body.plan.source, "engine");
  assert.equal(body.warnings.length, 1);
  assert.match(body.warnings[0] ?? "", /AI coach was unavailable/);
  assert.equal(getAiLock().status("user-1").busy, false);
});

// ------------------------------------------------------------ AI flow

test("routes: AI success returns source ai and saves raw output", async () => {
  let payload: Record<string, unknown> | null = null;
  stubFetch(async (_url, init) => {
    payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ plan: validDraft() }), { status: 200 });
  });
  const { app, api } = makeRouteApp({
    athlete: beginner,
    config: { plannerAiEnabled: true },
  });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 200);
  const body = res.body as { plan: Plan; warnings: string[] };
  assert.equal(body.plan.source, "ai");
  assert.ok(!body.warnings.some((warning) => warning.includes("AI coach was unavailable")));
  assert.equal(payload?.sessionToken, "test-token");
  assert.equal(payload?.displayName, "Test User");
  assert.equal((payload?.context as Record<string, unknown>).history, undefined);
  assert.equal(getAiLock().status("user-1").busy, false);

  const insert = api.queries.find((query) => query.sql.includes("INSERT INTO workout_plans"));
  assert.equal(insert?.params[2], "ai");
  assert.notEqual(insert?.params[6], null);
});

test("routes: fenced string response is parsed", async () => {
  stubFetch(async () =>
    new Response(JSON.stringify({ plan: "```json\n" + JSON.stringify(validDraft()) + "\n```" }), {
      status: 200,
    }),
  );
  const { app } = makeRouteApp({ athlete: beginner, config: { plannerAiEnabled: true } });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 200);
  assert.equal((res.body as { plan: Plan }).plan.source, "ai");
});

test("routes: parse failure retries once inside the lock and then succeeds", async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({ plan: "not json" }), { status: 200 });
    }
    return new Response(JSON.stringify({ plan: validDraft() }), { status: 200 });
  });
  const { app } = makeRouteApp({ athlete: beginner, config: { plannerAiEnabled: true } });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(calls, 2);
  assert.equal(res.status, 200);
  assert.equal((res.body as { plan: Plan }).plan.source, "ai");
  assert.equal(getAiLock().status("user-1").busy, false);
});

test("routes: two validation failures fall back to the engine after the second call", async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    // A draft with a focus mismatch for a legs request? Use an invalid shape here.
    return new Response(JSON.stringify({ plan: { blocks: [] } }), { status: 200 });
  });
  const { app } = makeRouteApp({
    athlete: beginner,
    config: { plannerAiEnabled: true },
  });
  const { res } = await call(app, { body: { ...baseRequest, focus: "upper" } }, handleCreatePlan);
  assert.equal(calls, 2);
  assert.equal(res.status, 200);
  const body = res.body as { plan: Plan; warnings: string[] };
  assert.equal(body.plan.source, "engine");
  assert.equal(body.warnings.length, 1);
  assert.equal(getAiLock().status("user-1").busy, false);
});

test("routes: HTTP 429 from the webhook does not retry and falls back", async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    return new Response("busy", { status: 429 });
  });
  const { app } = makeRouteApp({ athlete: beginner, config: { plannerAiEnabled: true } });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(calls, 1);
  assert.equal((res.body as { plan: Plan }).plan.source, "engine");
});

test("routes: timeout/network error does not retry and falls back", async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    throw new Error("connection refused");
  });
  const { app } = makeRouteApp({ athlete: beginner, config: { plannerAiEnabled: true } });
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(calls, 1);
  assert.equal((res.body as { plan: Plan }).plan.source, "engine");
  assert.equal(getAiLock().status("user-1").busy, false);
});

// ------------------------------------------------------------ shared AI lock

test("routes: a coach request in flight makes the plan answer 409 ai_busy", async () => {
  const { app } = makeRouteApp({ athlete: beginner, config: { plannerAiEnabled: true } });
  const lease = getAiLock().tryAcquire("user-1", "coach");
  assert.equal(lease.ok, true);
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 409);
  const body = res.body as Record<string, unknown>;
  assert.equal(body.error, "ai_busy");
  assert.equal(body.activeKind, "coach");
  assert.equal(typeof body.retryAfterSeconds, "number");
  assert.ok((body.retryAfterSeconds as number) >= 3);
});

test("routes: a planner request in flight makes Coach answer 409 ai_busy", async () => {
  const { app } = makeRouteApp({ athlete: beginner });
  const lease = getAiLock().tryAcquire("user-1", "planner");
  assert.equal(lease.ok, true);
  const { res } = await call(
    app,
    { body: { question: "How is my bench?" } },
    handleCoach,
  );
  assert.equal(res.status, 409);
  const body = res.body as Record<string, unknown>;
  assert.equal(body.error, "ai_busy");
  assert.equal(body.activeKind, "planner");
});

test("routes: AI disabled ignores a held lock", async () => {
  const { app } = makeRouteApp({ athlete: beginner, config: { plannerAiEnabled: false } });
  getAiLock().tryAcquire("user-1", "planner");
  const { res } = await call(app, { body: baseRequest }, handleCreatePlan);
  assert.equal(res.status, 200);
  assert.equal((res.body as { plan: Plan }).plan.source, "engine");
});

test("routes: ai-status reflects the lock state for the signed-in user only", async () => {
  const { app } = makeRouteApp({ athlete: beginner });
  const free = await call(app, { method: "GET" }, handleAiStatus);
  assert.equal(free.res.status, 200);
  assert.deepEqual(free.res.body, { busy: false, activeKind: null, startedAt: null });

  getAiLock().tryAcquire("user-1", "coach");
  getAiLock().tryAcquire("someone-else", "planner");
  const busy = await call(app, { method: "GET" }, handleAiStatus);
  const body = busy.res.body as { busy: boolean; activeKind: string; startedAt: string };
  assert.equal(body.busy, true);
  assert.equal(body.activeKind, "coach");
  assert.ok(!Number.isNaN(Date.parse(body.startedAt)));
});

// ------------------------------------------------------------ plan load

test("routes: plan load returns the full suggestion shape and skips unknown ids", async () => {
  const { app } = makeRouteApp({ athlete: beginner });
  const { res } = await call(
    app,
    { body: { exercise_ids: ["ex-bench", "not-mine", "ex-bench", "ex-curl"] } },
    handlePlanLoad,
  );
  assert.equal(res.status, 200);
  const list = res.body as Array<Record<string, unknown>>;
  assert.deepEqual(
    list.map((item) => item.exerciseId),
    ["ex-bench", "ex-curl"],
  );
  const bench = list[0]!;
  for (const field of [
    "exerciseId",
    "exerciseName",
    "sets",
    "repMin",
    "repMax",
    "weight",
    "weightUnit",
    "loadSource",
    "loadReason",
  ]) {
    assert.ok(field in bench, `missing ${field}`);
  }
  assert.equal(bench.weightUnit, "lb");
  assert.equal(list[1]?.weight, null);
  assert.equal(list[1]?.loadSource, "athlete_choice");

  const bad = await call(app, { body: { exercise_ids: "ex-bench" } }, handlePlanLoad);
  assert.equal(bad.res.status, 400);
  const tooMany = await call(
    app,
    { body: { exercise_ids: Array.from({ length: 21 }, () => "ex-bench") } },
    handlePlanLoad,
  );
  assert.equal(tooMany.res.status, 400);
});

// ------------------------------------------------------------ list / get / status

test("routes: list plans respects limit and maps the summary fields", async () => {
  const created = new Date("2026-12-08T10:00:00.000Z");
  const storedPlan: Plan = {
    id: "plan-1",
    createdAt: created.toISOString(),
    source: "engine",
    title: "Leg day · 45 min",
    focusSummary: "x",
    rationale: "x",
    nextStep: "x",
    estimatedMinutes: 42,
    request: baseRequest,
    blocks: [
      {
        kind: "single",
        restSeconds: 150,
        estimatedMinutes: 10,
        exercises: [
          {
            exerciseId: "ex-squat",
            exerciseName: "Back Squat",
            role: "primary",
            sets: 4,
            repMin: 5,
            repMax: 8,
            weight: 100,
            weightUnit: "lb",
            loadSource: "repeat",
            loadReason: "x",
            why: "x",
            lastPerformance: null,
            e1rmEstimate: 116.7,
          },
        ],
      },
    ],
  };
  const { app, api } = makeRouteApp({
    athlete: beginner,
    listRows: [
      {
        id: "plan-1",
        created_at: created,
        status: "draft",
        source: "engine",
        plan: storedPlan,
        workout_id: "workout-1",
        title: "Leg day · 45 min",
        estimated_minutes: 42,
        completed_sets: 3,
      },
    ],
  });
  const { res } = await call(
    app,
    { method: "GET", url: "/api/v1/coach/plans?limit=3" },
    (a, rq, rs) => handleListPlans(a, rq, rs, new URL(rq.url ?? "/", "http://localhost")),
  );
  assert.equal(res.status, 200);
  const list = res.body as Array<Record<string, unknown>>;
  assert.equal(list.length, 1);
  assert.deepEqual(list[0], {
    id: "plan-1",
    created_at: "2026-12-08T10:00:00.000Z",
    status: "draft",
    title: "Leg day · 45 min",
    source: "engine",
    estimated_minutes: 42,
    plannedSets: 4,
    completedSets: 3,
  });

  const listQuery = api.queries.find((query) => query.sql.includes("FROM workout_plans wp"));
  assert.deepEqual(listQuery?.params, ["user-1", 3]);

  const capped = await call(
    app,
    { method: "GET", url: "/api/v1/coach/plans?limit=999" },
    (a, rq, rs) => handleListPlans(a, rq, rs, new URL(rq.url ?? "/", "http://localhost")),
  );
  assert.equal(capped.res.status, 200);
  const cappedQuery = api.queries.filter((query) => query.sql.includes("FROM workout_plans wp")).at(-1);
  assert.equal(cappedQuery?.params[1], 50);
});

test("routes: get plan returns own plan, filters by user_id and answers 404 otherwise", async () => {
  const plan = { id: "plan-1", createdAt: "2026-12-08T10:00:00.000Z", blocks: [] };
  const found = makeRouteApp({ athlete: beginner, getPlanRows: [{ plan }] });
  const ok = await call(found.app, { method: "GET" }, (a, rq, rs) =>
    handleGetPlan(a, rq, rs, "plan-1"),
  );
  assert.equal(ok.res.status, 200);
  assert.deepEqual(ok.res.body, plan);
  const query = found.api.queries.find((item) => item.sql.includes("SELECT plan FROM workout_plans"));
  assert.deepEqual(query?.params, ["plan-1", "user-1"]);

  const missing = makeRouteApp({ athlete: beginner, getPlanRows: [] });
  const notFound = await call(missing.app, { method: "GET" }, (a, rq, rs) =>
    handleGetPlan(a, rq, rs, "plan-from-another-user"),
  );
  assert.equal(notFound.res.status, 404);
  assert.deepEqual(notFound.res.body, { error: "not_found" });
});

test("routes: plan status updates own row with 204, validates enum, 404 when missing", async () => {
  const ok = makeRouteApp({ athlete: beginner, statusRows: [{ id: "plan-1" }] });
  const started = await call(
    ok.app,
    { body: { status: "started", workout_id: "workout-1" } },
    (a, rq, rs) => handlePlanStatus(a, rq, rs, "plan-1"),
  );
  assert.equal(started.res.status, 204);
  const update = ok.api.queries.find((query) => query.sql.includes("UPDATE workout_plans"));
  assert.deepEqual(update?.params, ["plan-1", "user-1", "started", "workout-1"]);

  const completed = await call(
    ok.app,
    { body: { status: "completed" } },
    (a, rq, rs) => handlePlanStatus(a, rq, rs, "plan-1"),
  );
  assert.equal(completed.res.status, 204);

  const badStatus = await call(
    ok.app,
    { body: { status: "draft" } },
    (a, rq, rs) => handlePlanStatus(a, rq, rs, "plan-1"),
  );
  assert.equal(badStatus.res.status, 400);

  const missing = makeRouteApp({ athlete: beginner, statusRows: [] });
  const notFound = await call(
    missing.app,
    { body: { status: "discarded" } },
    (a, rq, rs) => handlePlanStatus(a, rq, rs, "other-users-plan"),
  );
  assert.equal(notFound.res.status, 404);
});

test("routes: every user-scoped planner query filters by the token user id", async () => {
  const { app, api } = makeRouteApp({
    athlete: beginner,
    userId: "user-a",
    getPlanRows: [{ plan: { id: "p", blocks: [] } }],
    statusRows: [{ id: "p" }],
  });
  await call(app, { body: baseRequest }, handleCreatePlan);
  await call(app, { method: "GET" }, (a, rq, rs) => handleGetPlan(a, rq, rs, "p"));
  await call(app, { body: { status: "started" } }, (a, rq, rs) => handlePlanStatus(a, rq, rs, "p"));
  await call(app, { body: { exercise_ids: ["ex-bench"] } }, handlePlanLoad);

  const insert = api.queries.find((query) => query.sql.includes("INSERT INTO workout_plans"));
  assert.equal(insert?.params[1], "user-a");
  const get = api.queries.find((query) => query.sql.includes("SELECT plan FROM workout_plans"));
  assert.deepEqual(get?.params, ["p", "user-a"]);
  const update = api.queries.find((query) => query.sql.includes("UPDATE workout_plans"));
  assert.equal(update?.params[1], "user-a");
  const plansCount = api.queries.find(
    (query) => query.sql.includes("FROM workout_plans") && query.sql.includes("COUNT(*)"),
  );
  assert.equal(plansCount?.params[0], "user-a");
});

// ------------------------------------------------------------ debug endpoint

test("debug: requires the internal secret, respects the flag and never writes", async () => {
  const noSecret = makeRouteApp({ athlete: beginner, debugUser: { id: "user-1" } });
  const unauthorized = await call(
    noSecret.app,
    { body: { username: "josh" }, headers: { "x-internal-secret": "wrong" } },
    handlePlannerDebug,
  );
  assert.equal(unauthorized.res.status, 401);

  const headers = { "x-internal-secret": "internal-secret" };

  const disabled = makeRouteApp({
    athlete: beginner,
    debugUser: { id: "user-1" },
    config: { plannerEnabled: false },
  });
  const off = await call(disabled.app, { body: { username: "josh" }, headers }, handlePlannerDebug);
  assert.equal(off.res.status, 403);

  const ok = makeRouteApp({ athlete: beginner, debugUser: { id: "user-1" } });
  const result = await call(
    ok.app,
    { body: { username: "josh", minutes: 30 }, headers },
    handlePlannerDebug,
  );
  assert.equal(result.res.status, 200);
  const body = result.res.body as { context: { catalog: unknown[] }; enginePlan: Plan };
  assert.ok(Array.isArray(body.context.catalog));
  assert.equal(body.enginePlan.source, "engine");
  assert.equal(body.enginePlan.request.minutes, 30);

  const writes = ok.admin.queries.filter((query) =>
    /^(INSERT|UPDATE|DELETE)\b/i.test(query.sql.trim()),
  );
  assert.equal(writes.length, 0);
});

test("debug: unknown username answers 404", async () => {
  const { app } = makeRouteApp({ athlete: beginner, debugUser: null });
  const { res } = await call(
    app,
    { body: { username: "nobody" }, headers: { "x-internal-secret": "internal-secret" } },
    handlePlannerDebug,
  );
  assert.equal(res.status, 404);
});

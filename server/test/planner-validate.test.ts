import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAiPlanDraft, stripCodeFence, contextForAi, buildPlannerPayload } from "../src/planner/ai.ts";
import { fixtureAthletes, fixtureContext, defaultRequest } from "../src/planner/__fixtures__/athletes.ts";
import { estimateDuration } from "../src/planner/engine/duration.ts";
import { validateAndAssemble } from "../src/planner/validate.ts";
import type { Plan, PlanRequest } from "../src/planner/types.ts";

const TODAY = "2026-12-08";
const fixtures = fixtureAthletes(TODAY);
const beginner = fixtures.beginner!;
const regular = fixtures.regular!;

const identity = { id: "plan-1", createdAt: "2026-12-08T10:00:00.000Z" };

function contextFor(overrides: Partial<PlanRequest> = {}) {
  const request = defaultRequest(overrides);
  return { request, context: fixtureContext(beginner, request) };
}

function draft(overrides: Record<string, unknown> = {}) {
  return {
    title: "Upper body plan",
    focus_summary: "A balanced 30-minute session.",
    rationale: "Built from your recent training.",
    blocks: [
      {
        kind: "single",
        exercises: [
          { exercise_id: "ex-bench", role: "primary", sets: 4, why: "Main push lift." },
          { exercise_id: "ex-row", role: "accessory", sets: 3, why: "Balances the push work." },
        ],
      },
    ],
    next_step: "Start the workout and log each set.",
    ...overrides,
  };
}

test("code fence stripping removes the fence and keeps the JSON", () => {
  const fenced = "```json\n{\"a\":1}\n```";
  assert.equal(stripCodeFence(fenced), "{\"a\":1}");
  assert.equal(stripCodeFence("{\"a\":1}"), "{\"a\":1}");
});

test("parse: { plan: draft } object", () => {
  const parsed = parseAiPlanDraft({ plan: draft() });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal((parsed.draft as { title: string }).title, "Upper body plan");
  }
});

test("parse: fenced string inside plan is parsed", () => {
  const parsed = parseAiPlanDraft({ plan: "```json\n" + JSON.stringify(draft()) + "\n```" });
  assert.equal(parsed.ok, true);
});

test("parse: top-level object with blocks is accepted", () => {
  const parsed = parseAiPlanDraft(draft());
  assert.equal(parsed.ok, true);
});

test("parse: garbage and missing blocks are rejected", () => {
  assert.equal(parseAiPlanDraft("not json at all").ok, false);
  assert.equal(parseAiPlanDraft({ plan: "{broken" }).ok, false);
  assert.equal(parseAiPlanDraft({ plan: { title: "x" } }).ok, false);
  assert.equal(parseAiPlanDraft({ nope: true }).ok, false);
});

test("payload omits full history and keeps the n8n field names", () => {
  const { request, context } = contextFor();
  const payload = buildPlannerPayload({
    sessionToken: "tok",
    displayName: "New Lifter",
    today: TODAY,
    weightUnit: "lb",
    request,
    context,
  });
  assert.equal(payload.sessionToken, "tok");
  assert.equal(payload.displayName, "New Lifter");
  assert.equal(payload.today, TODAY);
  assert.equal(payload.weightUnit, "lb");
  assert.deepEqual(payload.request, request);
  const ctx = payload.context as Record<string, unknown>;
  assert.equal(ctx.history, undefined);
  assert.ok(Array.isArray(ctx.catalog));
  assert.equal(contextForAi(context).history, undefined);
});

test("validator: drops unknown and avoided exercise ids and records fixes", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-bench", role: "primary", sets: 4, why: "Main push." },
            { exercise_id: "ex-not-mine", role: "accessory", sets: 3, why: "Nope." },
            { exercise_id: "ex-row", role: "accessory", sets: 3, why: "Pull." },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const ids = result.plan.blocks.flatMap((block) => block.exercises.map((ex) => ex.exerciseId));
  assert.deepEqual(ids, ["ex-bench", "ex-row"]);
  assert.ok(result.fixes.some((fix) => fix.includes("ex-not-mine")));
});

test("validator: ignores draft numbers and always fills engine values", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            {
              exercise_id: "ex-bench",
              role: "primary",
              sets: 4,
              why: "Main push.",
              weight: 999,
              reps: 99,
              repMin: 1,
              repMax: 1,
            },
          ],
        },
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-row", role: "accessory", sets: 3, why: "Pull." },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const bench = result.plan.blocks[0]!.exercises[0]!;
  // Beginner's latest bench session was 3x5 @ 100 lb; engine repeats 100.
  assert.equal(bench.weight, 100);
  assert.equal(bench.repMin, 5);
  assert.equal(bench.repMax, 8);
  assert.equal(bench.loadSource, "repeat");
  assert.equal(result.fixes.length, 0);
});

test("validator: drops duplicate exercises keeping the first", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-bench", role: "primary", sets: 4, why: "First." },
            { exercise_id: "ex-bench", role: "accessory", sets: 3, why: "Second." },
            { exercise_id: "ex-row", role: "accessory", sets: 3, why: "Pull." },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const exercises = result.plan.blocks.flatMap((block) => block.exercises);
  assert.equal(exercises.filter((ex) => ex.exerciseId === "ex-bench").length, 1);
  assert.equal(exercises[0]!.why, "First.");
  assert.ok(result.fixes.some((fix) => fix.includes("duplicate")));
});

test("validator: superset with wrong count splits into singles", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const three = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "superset",
          exercises: [
            { exercise_id: "ex-bench", role: "primary", sets: 3, why: "A" },
            { exercise_id: "ex-row", role: "accessory", sets: 3, why: "B" },
            { exercise_id: "ex-curl", role: "isolation", sets: 3, why: "C" },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in three));
  if (!("error" in three)) {
    assert.equal(three.plan.blocks.length, 3);
    assert.ok(three.plan.blocks.every((block) => block.kind === "single"));
    assert.ok(three.fixes.some((fix) => fix.includes("split a superset")));
  }

  const one = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "superset",
          exercises: [{ exercise_id: "ex-bench", role: "primary", sets: 3, why: "A" }],
        },
        {
          kind: "single",
          exercises: [{ exercise_id: "ex-row", role: "accessory", sets: 3, why: "B" }],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in one));
  if (!("error" in one)) {
    assert.equal(one.plan.blocks[0]!.kind, "single");
  }
});

test("validator: demotes non-compound and unknown-tag primaries", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-curl", role: "primary", sets: 3, why: "Curl." },
            { exercise_id: "ex-bench", role: "accessory", sets: 3, why: "Bench." },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const curl = result.plan.blocks[0]!.exercises[0]!;
  assert.equal(curl.role, "isolation");
  assert.ok(result.fixes.some((fix) => fix.includes("not compound")));

  // Unknown exercise with history in the catalog.
  const unknownAthlete = {
    ...beginner,
    exercises: [
      ...beginner.exercises,
      { exerciseId: "ex-mystery", name: "Mystery Sled Pull" },
    ],
    tags: { ...beginner.tags, "ex-mystery": { movementPattern: "other" as const, primaryMuscles: [], equipment: "other" as const, isCompound: false, isUnilateral: false, tagSource: "unknown" as const } },
    history: [
      ...beginner.history,
      {
        workoutId: "w-mystery",
        date: new Date(Date.parse(`${TODAY}T12:00:00.000Z`) - 5 * 86_400_000).toISOString(),
        durationMinutes: 50,
        exercises: [{ exerciseId: "ex-mystery", sets: [{ weight: 90, reps: 8, completed: true }] }],
      },
    ],
  };
  const unknownContext = fixtureContext(unknownAthlete, defaultRequest({ minutes: 45 }));
  const unknownResult = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-mystery", role: "primary", sets: 3, why: "Mystery." },
            { exercise_id: "ex-bench", role: "accessory", sets: 3, why: "Bench." },
          ],
        },
      ],
    }),
    unknownContext,
    defaultRequest({ minutes: 45 }),
    identity,
  );
  assert.ok(!("error" in unknownResult));
  if ("error" in unknownResult) return;
  const mystery = unknownResult.plan.blocks[0]!.exercises[0]!;
  assert.equal(mystery.role, "accessory");
  assert.ok(unknownResult.fixes.some((fix) => fix.includes("unknown movement tag")));
});

test("validator: clamps sets to role bounds then applies energy adjust", () => {
  const request = defaultRequest({ minutes: 45, energy: "low" });
  const context = fixtureContext(beginner, request);
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-bench", role: "primary", sets: 9, why: "Too many." },
            { exercise_id: "ex-row", role: "accessory", sets: 1, why: "Too few." },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const bench = result.plan.blocks[0]!.exercises[0]!;
  const row = result.plan.blocks[0]!.exercises[1]!;
  // primary clamp 5 -> energy -1 = 4; accessory clamp 2 -> -1 clamped to 2
  assert.equal(bench.sets, 4);
  assert.equal(row.sets, 2);
});

test("validator: cleans markdown and truncates long text", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(
    draft({
      title: "**Upper** `body` " + "x".repeat(100),
      focus_summary: "# Summary " + "y".repeat(300),
      rationale: "**Why** " + "z".repeat(1200),
      next_step: "```Next " + "n".repeat(400),
    }),
    context,
    request,
    identity,
  );
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const plan = result.plan;
  assert.ok(plan.title.length <= 60);
  assert.ok(!plan.title.includes("*") && !plan.title.includes("`"));
  assert.ok(plan.focusSummary.length <= 140);
  assert.ok(plan.rationale.length <= 900);
  assert.ok(plan.nextStep.length <= 200);
});

test("validator: output is a complete Plan with rest and minutes from the engine", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(draft(), context, request, identity);
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const plan: Plan = result.plan;
  assert.equal(plan.id, "plan-1");
  assert.equal(plan.createdAt, "2026-12-08T10:00:00.000Z");
  assert.equal(plan.source, "ai");
  assert.equal(plan.request.minutes, 45);
  const raw = estimateDuration(plan.blocks).totalMinutes;
  assert.equal(plan.estimatedMinutes, Math.round(raw));
  for (const block of plan.blocks) {
    assert.ok(block.restSeconds > 0);
    assert.ok(block.estimatedMinutes > 0);
  }
});

test("validator: trims an over-time plan to fit by reducing sets and dropping exercises", () => {
  const request = defaultRequest({ minutes: 20 });
  const regularContext = fixtureContext(regular, request);
  const blocks = Array.from({ length: 5 }, (_, index) => ({
    kind: "single" as const,
    exercises: [
      {
        exercise_id: ["ex-bench", "ex-row", "ex-squat", "ex-ohp", "ex-curl"][index]!,
        role: index === 0 ? ("primary" as const) : ("accessory" as const),
        sets: 4,
        why: "why",
      },
    ],
  }));
  const result = validateAndAssemble(draft({ blocks }), regularContext, request, identity);
  assert.ok(!("error" in result));
  if ("error" in result) return;
  const raw = estimateDuration(result.plan.blocks).totalMinutes;
  assert.ok(raw <= 20 * 1.1 + 1e-9, `raw=${raw}`);
  assert.ok(result.fixes.length > 0);
});

test("validator: warns when the plan is under 70% of the requested time", () => {
  const { request, context } = contextFor({ minutes: 90 });
  const result = validateAndAssemble(draft(), context, request, identity);
  assert.ok(!("error" in result));
  if ("error" in result) return;
  assert.ok(result.warnings.some((warning) => warning.includes("shorter")));
});

test("validator: rejects a plan with fewer than two exercises", () => {
  const { request, context } = contextFor({ minutes: 45 });
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [{ exercise_id: "ex-bench", role: "primary", sets: 4, why: "One." }],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok("error" in result);
});

test("validator: rejects a plan that does not match a requested focus", () => {
  const request = defaultRequest({ minutes: 45, focus: "legs" });
  const context = fixtureContext(beginner, request);
  const result = validateAndAssemble(
    draft({
      blocks: [
        {
          kind: "single",
          exercises: [
            { exercise_id: "ex-bench", role: "primary", sets: 3, why: "Push." },
            { exercise_id: "ex-ohp", role: "accessory", sets: 3, why: "Push." },
          ],
        },
      ],
    }),
    context,
    request,
    identity,
  );
  assert.ok("error" in result);
  if ("error" in result) assert.equal(result.error, "focus_mismatch");
});

test("validator: rejects a draft with the wrong shape", () => {
  const { request, context } = contextFor();
  const result = validateAndAssemble({ title: "No blocks" }, context, request, identity);
  assert.ok("error" in result);
});

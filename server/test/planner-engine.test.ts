import assert from "node:assert/strict";
import { test } from "node:test";
import { PLANNER_CONFIG } from "../src/planner/config.ts";
import { assemblePlanningContext, type PlannerData } from "../src/planner/context.ts";
import { normalizeExerciseName, resolveTags, defaultTagCount } from "../src/planner/defaultTags.ts";
import { fixtureAthletes } from "../src/planner/__fixtures__/athletes.ts";
import { computeBalance } from "../src/planner/engine/balance.ts";
import { computeHabits } from "../src/planner/engine/habits.ts";
import { estimateDuration } from "../src/planner/engine/duration.ts";
import { suggestLoad } from "../src/planner/engine/loads.ts";
import { buildEnginePlan } from "../src/planner/engine/plan.ts";
import { computeRecency } from "../src/planner/engine/recency.ts";
import type {
  ExerciseTags,
  HistorySession,
  PlanRequest,
  PlanningContext,
} from "../src/planner/types.ts";
import {
  AVOID_PATTERN_WORDS,
  FOCUS_PATTERNS,
  avoidMatchesExercise,
  focusMatchesExercise,
} from "../src/planner/vocab.ts";

const TODAY = "2026-12-08";
const fixtures = fixtureAthletes(TODAY);
const beginner = fixtures.beginner!;
const regular = fixtures.regular!;
const returning = fixtures.returning!;
const kgUser = fixtures.kgUser!;
const bodyweightOnly = fixtures.bodyweightOnly!;

function dateAgo(daysAgo: number): string {
  return new Date(Date.parse(`${TODAY}T12:00:00.000Z`) - daysAgo * 86_400_000).toISOString();
}

function sess(
  daysAgo: number,
  exercises: Array<{
    id: string;
    sets: Array<{
      weight: number;
      reps: number;
      warm?: boolean;
      completed?: boolean;
      countsForPrs?: boolean;
    }>;
  }>,
  minutes: number | null = 60,
): HistorySession {
  return {
    workoutId: `w-${daysAgo}`,
    date: dateAgo(daysAgo),
    durationMinutes: minutes,
    exercises: exercises.map((exercise) => ({
      exerciseId: exercise.id,
      sets: exercise.sets.map((set) => ({
        weight: set.weight,
        reps: set.reps,
        completed: set.completed ?? true,
        setTypeName: set.warm ? "Warm-up" : null,
        countsForPrs: set.countsForPrs ?? null,
      })),
    })),
  };
}

function straight(count: number, weight: number, reps: number) {
  return Array.from({ length: count }, () => ({ weight, reps }));
}

type ExerciseInput = { id?: string; exerciseId?: string; name: string; equipment?: string };

function exerciseIdOf(exercise: ExerciseInput): string {
  return exercise.id ?? exercise.exerciseId ?? "";
}

function makeTags(exercises: ExerciseInput[]) {
  const tags: Record<string, ExerciseTags> = {};
  for (const exercise of exercises) {
    tags[exerciseIdOf(exercise)] = resolveTags(exercise.name, exercise.equipment ?? null);
  }
  return tags;
}

function makeContext(
  exercises: ExerciseInput[],
  history: HistorySession[],
  options: { weightUnit?: "lb" | "kg"; request?: Partial<PlanRequest> } = {},
): PlanningContext {
  const tags = makeTags(exercises);
  const data: PlannerData = {
    displayName: "Test Athlete",
    weightUnit: options.weightUnit ?? "lb",
    exercises: exercises.map((exercise) => ({
      exerciseId: exerciseIdOf(exercise),
      name: exercise.name,
      equipmentId: null,
    })),
    tags,
    history,
    recency: computeRecency(history, tags, TODAY),
    balance: computeBalance(history, tags, TODAY),
    habits: computeHabits(history, TODAY, tags),
  };
  const request: PlanRequest = {
    minutes: 45,
    focus: "auto",
    energy: "normal",
    avoid: [],
    ...options.request,
  };
  return assemblePlanningContext(data, request, TODAY);
}

function defaultRequest(overrides: Partial<PlanRequest> = {}): PlanRequest {
  return { minutes: 45, focus: "auto", energy: "normal", avoid: [], ...overrides };
}

// ------------------------------------------------------------ vocabulary

test("focus map: push, pull, legs, upper, lower and full_body", () => {
  assert.ok(FOCUS_PATTERNS.push.includes("horizontal_push"));
  assert.ok(FOCUS_PATTERNS.push.includes("vertical_push"));
  assert.ok(FOCUS_PATTERNS.pull.includes("horizontal_pull"));
  assert.ok(FOCUS_PATTERNS.pull.includes("vertical_pull"));
  assert.ok(FOCUS_PATTERNS.legs.includes("squat"));
  assert.ok(FOCUS_PATTERNS.legs.includes("hinge"));
  assert.ok(FOCUS_PATTERNS.legs.includes("lunge"));
  assert.ok(FOCUS_PATTERNS.upper.includes("horizontal_push"));
  assert.ok(FOCUS_PATTERNS.upper.includes("vertical_pull"));
  assert.ok(FOCUS_PATTERNS.lower.includes("core"));
  assert.ok(FOCUS_PATTERNS.full_body.includes("carry"));
  assert.ok(FOCUS_PATTERNS.full_body.includes("conditioning"));
});

test("focus matching: push only takes push/chest/triceps isolation", () => {
  const curl = resolveTags("Biceps Curl");
  const pushdown = resolveTags("Triceps Pushdown");
  assert.equal(focusMatchesExercise("push", curl), false);
  assert.equal(focusMatchesExercise("push", pushdown), true);
  assert.equal(focusMatchesExercise("pull", curl), true);
  assert.equal(focusMatchesExercise("pull", pushdown), false);
  assert.equal(focusMatchesExercise("auto", curl), true);
});

test("avoid words match the 8 app pattern words", () => {
  assert.deepEqual(AVOID_PATTERN_WORDS.cardio, ["conditioning"]);
  const bench = resolveTags("Bench Press");
  const row = resolveTags("Barbell Row");
  assert.equal(avoidMatchesExercise(["push"], "ex-bench", bench), true);
  assert.equal(avoidMatchesExercise(["PULL"], "ex-bench", bench), false);
  assert.equal(avoidMatchesExercise(["pull"], "ex-row", row), true);
  assert.equal(avoidMatchesExercise(["ex-row"], "ex-row", row), true);
  const cardio = resolveTags("Rowing Machine Cardio");
  assert.equal(avoidMatchesExercise(["cardio"], "ex-cardio", cardio), false);
  assert.equal(
    avoidMatchesExercise(["cardio"], "ex-cardio", {
      movementPattern: "conditioning",
      primaryMuscles: [],
    }),
    true,
  );
});

// ------------------------------------------------------------ default tags

test("exercise name normalisation strips punctuation and extra spaces", () => {
  assert.equal(normalizeExerciseName("  Barbell-Bench   Press!! "), "barbell bench press");
  assert.equal(normalizeExerciseName("Pull-Up"), "pull up");
});

test("default tags resolve known exercises and strip noise words", () => {
  assert.equal(defaultTagCount() >= 34, true);
  assert.equal(resolveTags("Back Squat").movementPattern, "squat");
  assert.equal(resolveTags("Dumbbell Bench Press").movementPattern, "horizontal_push");
  assert.equal(resolveTags("Dumbbell Bench Press").equipment, "dumbbell");
  const noisy = resolveTags("Barbell Incline Bench Press");
  assert.equal(noisy.movementPattern, "horizontal_push");
  assert.equal(noisy.tagSource, "default");
  assert.equal(resolveTags("Pull-up").equipment, "bodyweight");
});

test("equipment row name overrides the map; unknown exercises are marked unknown", () => {
  const smith = resolveTags("Back Squat", "Smith Machine");
  assert.equal(smith.equipment, "machine");
  assert.equal(smith.movementPattern, "squat");

  const unknown = resolveTags("Zercher Sled Drag", "Cable");
  assert.equal(unknown.tagSource, "unknown");
  assert.equal(unknown.movementPattern, "other");
  assert.equal(unknown.equipment, "cable");
  assert.equal(unknown.isCompound, false);

  assert.equal(resolveTags("Zercher Sled Drag").tagSource, "unknown");
});

test("every seeded exercise has pattern, muscles, equipment and flags", () => {
  for (const name of [
    "Back Squat",
    "Front Squat",
    "Goblet Squat",
    "Leg Press",
    "Deadlift",
    "Romanian Deadlift",
    "Hip Thrust",
    "Lunge",
    "Split Squat",
    "Bench Press",
    "Incline Bench Press",
    "Dumbbell Bench Press",
    "Overhead Press",
    "Dumbbell Shoulder Press",
    "Push-up",
    "Dip",
    "Barbell Row",
    "Dumbbell Row",
    "Cable Row",
    "Pull-up",
    "Chin-up",
    "Lat Pulldown",
    "Face Pull",
    "Biceps Curl",
    "Hammer Curl",
    "Triceps Pushdown",
    "Skull Crusher",
    "Lateral Raise",
    "Leg Curl",
    "Leg Extension",
    "Calf Raise",
    "Plank",
    "Hanging Leg Raise",
    "Farmer Carry",
  ]) {
    const tag = resolveTags(name);
    assert.equal(tag.tagSource, "default", name);
    assert.notEqual(tag.movementPattern, "other", name);
    assert.ok(tag.primaryMuscles.length > 0, name);
    assert.ok(tag.equipment.length > 0, name);
  }
});

// ------------------------------------------------------------ recency

test("recency: days since last and sessions in the last 56 days", () => {
  const tags = makeTags([
    { id: "squat", name: "Back Squat" },
    { id: "row", name: "Barbell Row" },
  ]);
  const history = [sess(10, [{ id: "squat", sets: straight(3, 100, 5) }]), sess(3, [{ id: "squat", sets: straight(3, 105, 5) }])];
  const recency = computeRecency(history, tags, TODAY);
  assert.equal(recency.squat?.daysSinceLast, 3);
  assert.equal(recency.squat?.sessionsLast56d, 2);
  assert.equal(recency.squat?.lastDate, "2026-12-05");
  assert.equal(recency.row?.daysSinceLast, null);
  assert.equal(recency.row?.sessionsLast56d, 0);
});

test("recency ignores uncompleted sets", () => {
  const tags = makeTags([{ id: "squat", name: "Back Squat" }]);
  const history = [sess(2, [{ id: "squat", sets: [{ weight: 100, reps: 5, completed: false }] }])];
  const recency = computeRecency(history, tags, TODAY);
  assert.equal(recency.squat?.daysSinceLast, null);
});

// ------------------------------------------------------------ balance

test("balance: shares over 7/28/120 days and under-trained detection", () => {
  const exercises = [
    { id: "bench", name: "Bench Press" },
    { id: "row", name: "Barbell Row" },
  ];
  const tags = makeTags(exercises);
  const history: HistorySession[] = [
    // 100 days ago: 10 sets of push, 0 pull (outside 28 days)
    sess(100, [{ id: "bench", sets: straight(10, 100, 5) }]),
    // 5 days ago: 2 push, 8 pull
    sess(5, [
      { id: "bench", sets: straight(2, 100, 5) },
      { id: "row", sets: straight(8, 100, 8) },
    ]),
  ];
  const balance = computeBalance(history, tags, TODAY);
  const bench = balance.patterns.find((row) => row.pattern === "horizontal_push");
  const row = balance.patterns.find((row) => row.pattern === "horizontal_pull");
  assert.equal(bench?.sets28, 2);
  assert.equal(bench?.sets120, 12);
  assert.equal(row?.sets28, 8);
  assert.equal(row?.sets120, 8);
  assert.ok(Math.abs((bench?.share28 ?? 0) - 0.2) < 1e-9);
  assert.ok(Math.abs((row?.share120 ?? 0) - 0.4) < 1e-9);
  assert.ok(balance.underTrained.includes("horizontal_push"));
  assert.ok(!balance.underTrained.includes("horizontal_pull"));
  assert.equal(balance.muscles.chest?.sets28, 2);
  assert.equal(balance.muscles.back?.sets28, 8);
});

// ------------------------------------------------------------ habits

test("habits: weekdays, median minutes, exercises, pairings, first per pattern", () => {
  const exercises = [
    { id: "squat", name: "Back Squat" },
    { id: "bench", name: "Bench Press" },
  ];
  const tags = makeTags(exercises);
  const history: HistorySession[] = [
    sess(14, [
      { id: "squat", sets: straight(3, 100, 5) },
      { id: "bench", sets: straight(3, 100, 5) },
    ], 30),
    sess(7, [
      { id: "squat", sets: straight(3, 100, 5) },
      { id: "bench", sets: straight(3, 100, 5) },
    ], 50),
    sess(1, [{ id: "bench", sets: straight(3, 100, 5) }], null),
  ];
  const habits = computeHabits(history, TODAY, tags);
  assert.equal(habits.medianSessionMinutes, 40);
  assert.equal(habits.medianExercisesPerSession, 2);
  const pairing = habits.pairings.find(
    (row) => row.exerciseA === "bench" && row.exerciseB === "squat",
  );
  assert.equal(pairing?.count, 2);
  assert.equal(habits.usualFirstByPattern.squat, "squat");
  assert.ok(habits.usualWeekdays.length >= 1);
});

test("habits: median session minutes is null when no session has timing", () => {
  const history = [sess(5, [{ id: "squat", sets: straight(3, 100, 5) }], null)];
  const habits = computeHabits(history, TODAY);
  assert.equal(habits.medianSessionMinutes, null);
  assert.equal(habits.medianExercisesPerSession, 1);
});

// ------------------------------------------------------------ duration

test("duration: one primary single block matches the formula", () => {
  const estimate = estimateDuration([
    { kind: "single", exercises: [{ role: "primary", sets: 4, repMin: 5, repMax: 8 }] },
  ]);
  // work = 4 * max(25, 6.5*4=26) = 104; rest = 3*150 = 450; block = 554
  // total = 300 overhead + 180 ramp + 554 + 0 transitions + 150 final rest
  assert.equal(estimate.totalSeconds, 1184);
  assert.ok(Math.abs(estimate.totalMinutes - 1184 / 60) < 1e-9);
  assert.ok(Math.abs((estimate.blockMinutes[0] ?? 0) - 554 / 60) < 1e-9);
});

test("duration: two single blocks add transition and final rest", () => {
  const estimate = estimateDuration([
    { kind: "single", exercises: [{ role: "primary", sets: 4, repMin: 5, repMax: 8 }] },
    { kind: "single", exercises: [{ role: "isolation", sets: 3, repMin: 10, repMax: 15 }] },
  ]);
  // isolation work = 3 * 50 = 150; rest = 2*60 = 120; block = 270
  assert.equal(estimate.totalSeconds, 300 + 180 + 554 + 270 + 60 + 60);
  assert.equal(estimate.blockSeconds[1], 270);
});

test("duration: superset block uses rounds and superset rest", () => {
  const estimate = estimateDuration([
    {
      kind: "superset",
      exercises: [
        { role: "accessory", sets: 3, repMin: 8, repMax: 12 },
        { role: "accessory", sets: 3, repMin: 8, repMax: 12 },
      ],
    },
  ]);
  // work per set = max(25, 10*4=40); rounds 3 -> 3*(40+40)=240; rest 2*90=180; block 420
  // no primary -> no ramp; final rest accessory = 90
  assert.equal(estimate.totalSeconds, 300 + 0 + 420 + 0 + 90);
  assert.equal(estimate.blockSeconds[0], 420);
});

test("duration: empty plan is just the session overhead", () => {
  const estimate = estimateDuration([]);
  assert.equal(estimate.totalSeconds, 300);
  assert.equal(estimate.totalMinutes, 5);
});

// ------------------------------------------------------------ loads

const loadExercises = [
  { id: "squat", name: "Back Squat" },
  { id: "bench", name: "Bench Press" },
  { id: "curl", name: "Biceps Curl" },
  { id: "pushup", name: "Push-up" },
  { id: "kbsquat", name: "Goblet Squat" },
];
const loadTags = makeTags(loadExercises);

test("load: all reps at repMax progresses by one increment", () => {
  const history = [sess(7, [{ id: "bench", sets: straight(3, 100, 8) }])];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.weight, 105);
  assert.equal(suggestion.loadSource, "progression");
  assert.equal(suggestion.repMin, 5);
  assert.equal(suggestion.repMax, 8);
  assert.match(suggestion.loadReason, /\+5 lb/);
  assert.deepEqual(suggestion.lastPerformance, { date: "2026-12-01", summary: "3x8 @ 100 lb" });
});

test("load: any set below repMin repeats the same weight", () => {
  const history = [sess(7, [{ id: "bench", sets: straight(3, 100, 4) }])];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.weight, 100);
  assert.equal(suggestion.loadSource, "repeat");
  assert.match(suggestion.loadReason, /below 5/);
});

test("load: in-range reps repeat and aim to add reps", () => {
  const history = [sess(7, [{ id: "bench", sets: straight(3, 100, 6) }])];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.weight, 100);
  assert.equal(suggestion.loadSource, "repeat");
  assert.match(suggestion.loadReason, /add reps/);
});

test("load: 21+ day gap eases back 10% and rounds down to the increment", () => {
  const history = [sess(25, [{ id: "bench", sets: straight(3, 100, 5) }])];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.weight, 90);
  assert.equal(suggestion.loadSource, "deload_after_gap");
  assert.match(suggestion.loadReason, /25 days ago/);
  assert.match(suggestion.loadReason, /10%/);
});

test("load: 60+ day gap uses the 20% factor (returning athlete)", () => {
  const data = { ...beginner, history: returning.history, tags: returning.tags };
  void data;
  const suggestion = suggestLoad(
    "ex-squat",
    returning.history,
    returning.tags,
    "primary",
    "lb",
    TODAY,
  );
  // 230 * 0.8 = 184 -> rounded down to a 5 lb increment = 180
  assert.equal(suggestion.weight, 180);
  assert.equal(suggestion.loadSource, "deload_after_gap");
  assert.match(suggestion.loadReason, /20%/);
});

test("load: no history returns athlete_choice with the exact reason", () => {
  const suggestion = suggestLoad("curl", [], loadTags, "isolation", "lb", TODAY);
  assert.equal(suggestion.weight, null);
  assert.equal(suggestion.loadSource, "athlete_choice");
  assert.equal(
    suggestion.loadReason,
    "No recent history — pick a weight you could lift for about 2 more reps.",
  );
  assert.equal(suggestion.lastPerformance, null);
  assert.equal(suggestion.e1rmEstimate, null);
});

test("load: bodyweight exercises return null weight and bodyweight source", () => {
  const history = [sess(4, [{ id: "pushup", sets: straight(3, 0, 18) }])];
  const suggestion = suggestLoad("pushup", history, loadTags, "accessory", "lb", TODAY);
  assert.equal(suggestion.weight, null);
  assert.equal(suggestion.loadSource, "bodyweight");
  assert.equal(suggestion.lastPerformance?.summary, "3x18 bodyweight");
});

test("load: kg exercises progress by the kg increment", () => {
  const history = [sess(3, [{ id: "bench", sets: straight(3, 60, 8) }])];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "kg", TODAY);
  assert.equal(suggestion.weight, 62.5);
  assert.equal(suggestion.weightUnit, "kg");
  assert.equal(suggestion.loadSource, "progression");
});

test("load: warm-up sets are excluded from working sets", () => {
  const history = [
    sess(3, [
      {
        id: "bench",
        sets: [
          { weight: 45, reps: 10, warm: true },
          ...straight(3, 100, 5),
        ],
      },
    ]),
  ];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.lastPerformance?.summary, "3x5 @ 100 lb");
  assert.equal(suggestion.weight, 100);
});

test("load: without type info, sets below 60% of the heaviest set are ignored", () => {
  const history = [
    sess(3, [
      {
        id: "bench",
        sets: [
          { weight: 50, reps: 10 },
          ...straight(3, 100, 5),
        ],
      },
    ]),
  ];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.lastPerformance?.summary, "3x5 @ 100 lb");
  assert.equal(suggestion.weight, 100);
});

test("load: old heavy session does not carry forward above latest+increment", () => {
  const history = [
    sess(60, [{ id: "bench", sets: straight(3, 150, 8) }]),
    sess(5, [{ id: "bench", sets: straight(3, 50, 8) }]),
  ];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.weight, 55);
  assert.ok((suggestion.weight ?? 0) <= 150 + 5);
});

test("load: 3+ sessions use median reps +/- 2 clamped to 3-20", () => {
  const history = [
    sess(20, [{ id: "bench", sets: straight(3, 90, 5) }]),
    sess(12, [{ id: "bench", sets: straight(3, 95, 5) }]),
    sess(4, [{ id: "bench", sets: straight(3, 100, 5) }]),
  ];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.repMin, 3);
  assert.equal(suggestion.repMax, 7);
});

test("load: e1RM uses Epley on the best recent working set", () => {
  const history = [sess(6, [{ id: "bench", sets: straight(3, 100, 5) }])];
  const suggestion = suggestLoad("bench", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.e1rmEstimate, 116.7);
});

test("load: kettlebell increment is 9 lb", () => {
  const history = [sess(5, [{ id: "kbsquat", sets: straight(3, 53, 8) }])];
  const suggestion = suggestLoad("kbsquat", history, loadTags, "primary", "lb", TODAY);
  assert.equal(suggestion.weight, 62);
  assert.equal(suggestion.loadSource, "progression");
});

// ------------------------------------------------------------ engine plan

test("engine: beginner 45-minute plan has valid shape and fits the time", () => {
  const context = makeContext(
    beginner.exercises,
    beginner.history,
    { request: { minutes: 45 } },
  );
  const plan = buildEnginePlan(defaultRequest({ minutes: 45 }), context, {
    id: "plan-1",
    createdAt: "2026-12-08T10:00:00.000Z",
  });
  assert.equal(plan.source, "engine");
  assert.equal(plan.id, "plan-1");
  assert.equal(plan.createdAt, "2026-12-08T10:00:00.000Z");
  const all = plan.blocks.flatMap((block) => block.exercises);
  assert.ok(all.length >= 2);
  assert.ok(all.length <= PLANNER_CONFIG.maxExercises);
  const raw = estimateDuration(plan.blocks).totalMinutes;
  assert.ok(raw <= 45 * PLANNER_CONFIG.timeTolerance + 1e-9);
  assert.equal(plan.estimatedMinutes, Math.round(raw));
  assert.ok(plan.title.length <= 60);
  assert.ok(plan.focusSummary.length <= 140);
  assert.ok(plan.rationale.length <= 900);
  assert.ok(plan.nextStep.length <= 200);
  for (const exercise of all) {
    assert.ok(exercise.why.length <= 160);
    assert.equal(exercise.weightUnit, "lb");
  }
});

test("engine: same input gives the same plan (deterministic)", () => {
  const contextA = makeContext(beginner.exercises, beginner.history, { request: { minutes: 45 } });
  const contextB = makeContext(beginner.exercises, beginner.history, { request: { minutes: 45 } });
  const planA = buildEnginePlan(defaultRequest({ minutes: 45 }), contextA, {
    id: "same",
    createdAt: "2026-12-08T10:00:00.000Z",
  });
  const planB = buildEnginePlan(defaultRequest({ minutes: 45 }), contextB, {
    id: "same",
    createdAt: "2026-12-08T10:00:00.000Z",
  });
  assert.deepEqual(planA, planB);
});

test("engine: every regular-lifter plan fits for 15 to 120 minutes", () => {
  for (const minutes of [15, 20, 30, 45, 60, 75, 90, 120]) {
    const request = defaultRequest({ minutes });
    const context = makeContext(regular.exercises, regular.history, { request });
    const plan = buildEnginePlan(request, context);
    const raw = estimateDuration(plan.blocks).totalMinutes;
    assert.ok(
      raw <= minutes * PLANNER_CONFIG.timeTolerance + 1e-9,
      `minutes=${minutes} raw=${raw}`,
    );
    assert.ok(plan.blocks.flatMap((block) => block.exercises).length >= 2, `minutes=${minutes}`);
  }
});

test("engine: avoid list removes exercise ids and pattern words", () => {
  const request = defaultRequest({ minutes: 45, avoid: ["ex-squat", "squat"] });
  const context = makeContext(beginner.exercises, beginner.history, { request });
  const plan = buildEnginePlan(request, context);
  const ids = plan.blocks.flatMap((block) => block.exercises.map((exercise) => exercise.exerciseId));
  assert.ok(!ids.includes("ex-squat"));
  assert.ok(!context.catalog.some((entry) => entry.exerciseId === "ex-squat"));
});

test("engine: unknown-tag exercises are never primary", () => {
  const exercises = [
    { id: "squat", name: "Back Squat" },
    { id: "mystery", name: "Mystery Sled Pull" },
    { id: "curl", name: "Biceps Curl" },
  ];
  const history = [
    sess(6, [{ id: "squat", sets: straight(3, 100, 5) }]),
    sess(4, [
      { id: "mystery", sets: straight(3, 90, 8) },
      { id: "curl", sets: straight(3, 25, 10) },
    ]),
  ];
  const request = defaultRequest({ minutes: 45 });
  const context = makeContext(exercises, history, { request });
  const plan = buildEnginePlan(request, context);
  for (const exercise of plan.blocks.flatMap((block) => block.exercises)) {
    if (exercise.exerciseId === "mystery") {
      assert.notEqual(exercise.role, "primary");
    }
  }
});

test("engine: low energy reduces set counts but never below the role minimum", () => {
  const normalRequest = defaultRequest({ minutes: 60, energy: "normal" });
  const lowRequest = defaultRequest({ minutes: 60, energy: "low" });
  const normalContext = makeContext(regular.exercises, regular.history, { request: normalRequest });
  const lowContext = makeContext(regular.exercises, regular.history, { request: lowRequest });
  const normal = buildEnginePlan(normalRequest, normalContext);
  const low = buildEnginePlan(lowRequest, lowContext);
  const normalSets = normal.blocks.flatMap((block) => block.exercises).reduce((sum, e) => sum + e.sets, 0);
  const lowSets = low.blocks.flatMap((block) => block.exercises).reduce((sum, e) => sum + e.sets, 0);
  assert.ok(lowSets < normalSets);
  for (const exercise of low.blocks.flatMap((block) => block.exercises)) {
    assert.ok(exercise.sets >= PLANNER_CONFIG.setBounds[exercise.role][0]);
    assert.ok(exercise.sets <= PLANNER_CONFIG.setBounds[exercise.role][1]);
  }
});

test("engine: auto focus follows an under-trained pattern", () => {
  const exercises = [
    { id: "bench", name: "Bench Press" },
    { id: "row", name: "Barbell Row" },
    { id: "squat", name: "Back Squat" },
  ];
  const history = [
    sess(100, [{ id: "bench", sets: straight(10, 100, 5) }]),
    sess(100, [{ id: "squat", sets: straight(10, 100, 5) }]),
    sess(4, [
      { id: "bench", sets: straight(2, 100, 6) },
      { id: "row", sets: straight(10, 100, 8) },
      { id: "squat", sets: straight(10, 100, 5) },
    ]),
  ];
  const request = defaultRequest({ minutes: 45, focus: "auto" });
  const context = makeContext(exercises, history, { request });
  assert.ok(context.balance.underTrained.includes("horizontal_push"));
  const plan = buildEnginePlan(request, context);
  assert.equal(plan.request.focus, "auto");
  // The under-trained pattern is push, so a push movement is picked as a primary.
  const primaries = plan.blocks
    .flatMap((block) => block.exercises)
    .filter((exercise) => exercise.role === "primary");
  assert.ok(primaries.some((exercise) => exercise.exerciseId === "bench"));
});

test("engine: superset blocks have exactly two exercises and 90 s rest", () => {
  const request = defaultRequest({ minutes: 30 });
  const context = makeContext(regular.exercises, regular.history, { request });
  const plan = buildEnginePlan(request, context);
  for (const block of plan.blocks) {
    if (block.kind === "superset") {
      assert.equal(block.exercises.length, 2);
      assert.equal(block.restSeconds, PLANNER_CONFIG.restSeconds.supersetPair);
    } else {
      assert.equal(block.exercises.length, 1);
      assert.equal(block.restSeconds, PLANNER_CONFIG.restSeconds[block.exercises[0]!.role]);
    }
  }
});

test("engine: kg and bodyweight athletes get the right load shapes", () => {
  const kgRequest = defaultRequest({ minutes: 45, focus: "legs" });
  const kgContext = makeContext(kgUser.exercises, kgUser.history, {
    weightUnit: "kg",
    request: kgRequest,
  });
  const kgPlan = buildEnginePlan(kgRequest, kgContext);
  const kgExercises = kgPlan.blocks.flatMap((block) => block.exercises);
  assert.ok(kgExercises.length >= 2);
  for (const exercise of kgExercises) {
    assert.equal(exercise.weightUnit, "kg");
    if (exercise.weight !== null) {
      assert.ok(Math.abs(exercise.weight / 2.5 - Math.round(exercise.weight / 2.5)) < 1e-9);
    }
  }

  const bwRequest = defaultRequest({ minutes: 30 });
  const bwContext = makeContext(bodyweightOnly.exercises, bodyweightOnly.history, {
    request: bwRequest,
  });
  const bwPlan = buildEnginePlan(bwRequest, bwContext);
  const bwExercises = bwPlan.blocks.flatMap((block) => block.exercises);
  assert.ok(bwExercises.length >= 2);
  for (const exercise of bwExercises) {
    if (exercise.loadSource === "bodyweight") assert.equal(exercise.weight, null);
  }
});

test("engine: returning athlete gets deload loads", () => {
  const request = defaultRequest({ minutes: 45, focus: "upper" });
  const context = makeContext(returning.exercises, returning.history, { request });
  const plan = buildEnginePlan(request, context);
  const exercises = plan.blocks.flatMap((block) => block.exercises);
  assert.ok(exercises.some((exercise) => exercise.loadSource === "deload_after_gap"));
});

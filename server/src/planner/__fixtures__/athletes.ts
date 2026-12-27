import { resolveTags } from "../defaultTags.ts";
import { assemblePlanningContext, type PlannerData } from "../context.ts";
import { computeBalance } from "../engine/balance.ts";
import { computeHabits } from "../engine/habits.ts";
import { computeRecency } from "../engine/recency.ts";
import type {
  ExerciseTags,
  HistorySession,
  PlanRequest,
  PlanningContext,
} from "../types.ts";

/**
 * Five fixture athletes for the planner tests:
 *  - beginner: 3 workouts
 *  - regular: 12 weeks of training
 *  - returning: last session 72 days ago (after a 70-day break)
 *  - kgUser: profile unit is kg
 *  - bodyweightOnly: only bodyweight exercises
 */

export interface FixtureExercise {
  exerciseId: string;
  name: string;
  equipmentName?: string;
}

export interface FixtureAthlete {
  name: string;
  displayName: string;
  weightUnit: "lb" | "kg";
  today: string;
  exercises: FixtureExercise[];
  history: HistorySession[];
  tags: Record<string, ExerciseTags>;
}

export interface FixtureSetInput {
  weight: number;
  reps: number;
  setTypeName?: string | null;
  countsForPrs?: boolean | null;
  completed?: boolean;
}

function dateAgo(today: string, days: number): string {
  const base = Date.parse(`${today.slice(0, 10)}T12:00:00.000Z`);
  return new Date(base - days * 86_400_000).toISOString();
}

function session(
  today: string,
  workoutId: string,
  daysAgo: number,
  durationMinutes: number,
  exercises: Array<{ exerciseId: string; sets: FixtureSetInput[] }>,
): HistorySession {
  return {
    workoutId,
    date: dateAgo(today, daysAgo),
    durationMinutes,
    exercises: exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: exercise.sets.map((set) => ({
        weight: set.weight,
        reps: set.reps,
        completed: set.completed ?? true,
        setTypeName: set.setTypeName ?? null,
        countsForPrs: set.countsForPrs ?? null,
      })),
    })),
  };
}

function straightSets(count: number, weight: number, reps: number): FixtureSetInput[] {
  return Array.from({ length: count }, () => ({ weight, reps }));
}

function withTags(exercises: FixtureExercise[]): Record<string, ExerciseTags> {
  const tags: Record<string, ExerciseTags> = {};
  for (const exercise of exercises) {
    tags[exercise.exerciseId] = resolveTags(exercise.name, exercise.equipmentName ?? null);
  }
  return tags;
}

function makeAthlete(
  name: string,
  displayName: string,
  weightUnit: "lb" | "kg",
  today: string,
  exercises: FixtureExercise[],
  history: HistorySession[],
): FixtureAthlete {
  return {
    name,
    displayName,
    weightUnit,
    today,
    exercises,
    history,
    tags: withTags(exercises),
  };
}

function beginner(today: string): FixtureAthlete {
  const exercises: FixtureExercise[] = [
    { exerciseId: "ex-squat", name: "Back Squat" },
    { exerciseId: "ex-bench", name: "Bench Press" },
    { exerciseId: "ex-deadlift", name: "Deadlift" },
    { exerciseId: "ex-ohp", name: "Overhead Press" },
    { exerciseId: "ex-row", name: "Barbell Row" },
    { exerciseId: "ex-curl", name: "Biceps Curl" },
  ];
  const history: HistorySession[] = [
    session(today, "w-1", 20, 50, [
      { exerciseId: "ex-squat", sets: straightSets(3, 95, 5) },
      { exerciseId: "ex-bench", sets: straightSets(3, 95, 5) },
    ]),
    session(today, "w-2", 14, 52, [
      { exerciseId: "ex-deadlift", sets: straightSets(3, 135, 5) },
      { exerciseId: "ex-ohp", sets: straightSets(3, 65, 8) },
    ]),
    session(today, "w-3", 7, 55, [
      { exerciseId: "ex-squat", sets: straightSets(3, 100, 5) },
      { exerciseId: "ex-bench", sets: straightSets(3, 100, 5) },
    ]),
  ];
  return makeAthlete("beginner", "New Lifter", "lb", today, exercises, history);
}

function regular(today: string): FixtureAthlete {
  const exercises: FixtureExercise[] = [
    { exerciseId: "ex-squat", name: "Back Squat" },
    { exerciseId: "ex-bench", name: "Bench Press" },
    { exerciseId: "ex-ohp", name: "Overhead Press" },
    { exerciseId: "ex-row", name: "Barbell Row" },
    { exerciseId: "ex-pulldown", name: "Lat Pulldown" },
    { exerciseId: "ex-rdl", name: "Romanian Deadlift" },
    { exerciseId: "ex-curl", name: "Biceps Curl" },
    { exerciseId: "ex-triceps", name: "Triceps Pushdown" },
    { exerciseId: "ex-lateral", name: "Lateral Raise" },
    { exerciseId: "ex-legcurl", name: "Leg Curl" },
    { exerciseId: "ex-calf", name: "Calf Raise" },
  ];
  const history: HistorySession[] = [];
  // 12 weeks, 3 sessions a week: push, pull, legs.
  for (let week = 0; week < 12; week += 1) {
    const baseDays = 2 + week * 7;
    const squatWeight = 185 + week * 5;
    history.push(
      session(today, `w-${week}-push`, baseDays, 60, [
        { exerciseId: "ex-bench", sets: straightSets(4, 135 + week * 5, 5) },
        { exerciseId: "ex-ohp", sets: straightSets(3, 85 + week * 2.5, 8) },
        { exerciseId: "ex-triceps", sets: straightSets(3, 50 + week * 2.5, 12) },
        { exerciseId: "ex-lateral", sets: straightSets(3, 15, 12) },
      ]),
      session(today, `w-${week}-pull`, baseDays + 2, 58, [
        { exerciseId: "ex-row", sets: straightSets(4, 135 + week * 5, 8) },
        { exerciseId: "ex-pulldown", sets: straightSets(3, 90 + week * 2.5, 10) },
        { exerciseId: "ex-curl", sets: straightSets(3, 25 + week * 2.5, 10) },
      ]),
      session(today, `w-${week}-legs`, baseDays + 4, 62, [
        { exerciseId: "ex-squat", sets: straightSets(4, squatWeight, 5) },
        { exerciseId: "ex-rdl", sets: straightSets(3, 155 + week * 5, 8) },
        { exerciseId: "ex-legcurl", sets: straightSets(3, 60 + week * 2.5, 12) },
        { exerciseId: "ex-calf", sets: straightSets(3, 90, 15) },
      ]),
    );
  }
  return makeAthlete("regular", "Regular Lifter", "lb", today, exercises, history);
}

function returning(today: string): FixtureAthlete {
  const exercises: FixtureExercise[] = [
    { exerciseId: "ex-squat", name: "Back Squat" },
    { exerciseId: "ex-bench", name: "Bench Press" },
    { exerciseId: "ex-deadlift", name: "Deadlift" },
    { exerciseId: "ex-row", name: "Barbell Row" },
  ];
  const history: HistorySession[] = [
    session(today, "w-1", 81, 60, [
      { exerciseId: "ex-squat", sets: straightSets(4, 225, 5) },
      { exerciseId: "ex-bench", sets: straightSets(4, 165, 5) },
    ]),
    session(today, "w-2", 76, 60, [
      { exerciseId: "ex-deadlift", sets: straightSets(3, 275, 5) },
      { exerciseId: "ex-row", sets: straightSets(3, 145, 8) },
    ]),
    session(today, "w-3", 72, 58, [
      { exerciseId: "ex-squat", sets: straightSets(4, 230, 5) },
      { exerciseId: "ex-bench", sets: straightSets(4, 170, 5) },
    ]),
  ];
  return makeAthlete("returning", "Returning Athlete", "lb", today, exercises, history);
}

function kgUser(today: string): FixtureAthlete {
  const exercises: FixtureExercise[] = [
    { exerciseId: "ex-squat", name: "Back Squat" },
    { exerciseId: "ex-bench", name: "Bench Press" },
    { exerciseId: "ex-row", name: "Barbell Row" },
    { exerciseId: "ex-legcurl", name: "Leg Curl" },
  ];
  const history: HistorySession[] = [
    session(today, "w-1", 10, 55, [
      { exerciseId: "ex-squat", sets: straightSets(4, 80, 5) },
      { exerciseId: "ex-bench", sets: straightSets(4, 60, 5) },
    ]),
    session(today, "w-2", 5, 55, [
      { exerciseId: "ex-row", sets: straightSets(3, 50, 8) },
      { exerciseId: "ex-legcurl", sets: straightSets(3, 30, 12) },
    ]),
    session(today, "w-3", 2, 55, [
      { exerciseId: "ex-squat", sets: straightSets(4, 82.5, 5) },
      { exerciseId: "ex-bench", sets: straightSets(4, 62.5, 5) },
    ]),
  ];
  return makeAthlete("kgUser", "Metric Lifter", "kg", today, exercises, history);
}

function bodyweightOnly(today: string): FixtureAthlete {
  const exercises: FixtureExercise[] = [
    { exerciseId: "ex-pushup", name: "Push-up" },
    { exerciseId: "ex-pullup", name: "Pull-up" },
    { exerciseId: "ex-plank", name: "Plank" },
    { exerciseId: "ex-lunge", name: "Lunge" },
  ];
  const history: HistorySession[] = [
    session(today, "w-1", 12, 40, [
      { exerciseId: "ex-pushup", sets: straightSets(3, 0, 15) },
      { exerciseId: "ex-pullup", sets: straightSets(3, 0, 6) },
    ]),
    session(today, "w-2", 8, 40, [
      { exerciseId: "ex-lunge", sets: straightSets(3, 0, 12) },
      { exerciseId: "ex-plank", sets: [{ weight: 0, reps: 1 }, { weight: 0, reps: 1 }] },
    ]),
    session(today, "w-3", 4, 42, [
      { exerciseId: "ex-pushup", sets: straightSets(3, 0, 18) },
      { exerciseId: "ex-pullup", sets: straightSets(3, 0, 7) },
    ]),
  ];
  return makeAthlete("bodyweightOnly", "Bodyweight Athlete", "lb", today, exercises, history);
}

export function fixtureAthletes(today = "2026-12-08"): Record<string, FixtureAthlete> {
  return {
    beginner: beginner(today),
    regular: regular(today),
    returning: returning(today),
    kgUser: kgUser(today),
    bodyweightOnly: bodyweightOnly(today),
  };
}

export function fixtureData(athlete: FixtureAthlete): PlannerData {
  const today = athlete.today;
  const recency = computeRecency(athlete.history, athlete.tags, today);
  const balance = computeBalance(athlete.history, athlete.tags, today);
  const habits = computeHabits(athlete.history, today, athlete.tags);
  return {
    displayName: athlete.displayName,
    weightUnit: athlete.weightUnit,
    exercises: athlete.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      equipmentId: null,
    })),
    tags: athlete.tags,
    history: athlete.history,
    recency,
    balance,
    habits,
  };
}

export function fixtureContext(
  athlete: FixtureAthlete,
  request: PlanRequest,
): PlanningContext {
  return assemblePlanningContext(fixtureData(athlete), request, athlete.today);
}

export function defaultRequest(overrides: Partial<PlanRequest> = {}): PlanRequest {
  return { minutes: 45, focus: "auto", energy: "normal", avoid: [], ...overrides };
}

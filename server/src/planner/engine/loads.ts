import { PLANNER_CONFIG } from "../config.ts";
import { clamp, daysBetween, median, parseDateMs, roundTo, toDateOnly } from "../dates.ts";
import type {
  ExerciseTags,
  HistorySession,
  HistorySet,
  LoadSuggestion,
} from "../types.ts";
import type { Equipment, PlanRole } from "../vocab.ts";

/**
 * Double-progression load suggestion for one exercise.
 *
 * History weights are stored in the athlete's profile unit, which is the same
 * number as the output unit (`lbs` -> `lb`, `kg` -> `kg`). Rounding happens
 * after the unit step, to the equipment's increment.
 */

interface ExerciseSession {
  workoutId: string;
  date: string;
  daysAgo: number;
  workingSets: HistorySet[];
}

function isWarmup(set: HistorySet): boolean {
  const type = (set.setTypeName ?? "").toLowerCase();
  if (type.includes("warm")) return true;
  return set.countsForPrs === false;
}

function hasTypeInfo(sets: readonly HistorySet[]): boolean {
  return sets.some(
    (set) =>
      (set.setTypeName !== undefined && set.setTypeName !== null && set.setTypeName !== "") ||
      typeof set.countsForPrs === "boolean",
  );
}

function workingSetsFor(sets: readonly HistorySet[]): HistorySet[] {
  const completed = sets.filter(
    (set) => set.completed === true && set.reps > 0 && Number.isFinite(set.weight) && set.weight >= 0,
  );
  const nonWarm = completed.filter((set) => !isWarmup(set));
  if (hasTypeInfo(completed)) return nonWarm;
  const heaviest = nonWarm.reduce((max, set) => Math.max(max, set.weight), 0);
  if (heaviest <= 0) return nonWarm;
  return nonWarm.filter((set) => set.weight >= heaviest * 0.6);
}

function incrementFor(unit: "lb" | "kg", equipment: Equipment): number {
  const table = PLANNER_CONFIG.increments[unit];
  switch (equipment) {
    case "barbell":
      return table.barbell;
    case "dumbbell":
      return table.dumbbell;
    case "kettlebell":
      return table.kettlebell;
    case "machine":
      return table.machine;
    case "cable":
      return table.cable;
    default:
      return table.other;
  }
}

function roundToIncrement(value: number, increment: number, mode: "nearest" | "down"): number {
  const steps = value / increment;
  const rounded = mode === "down" ? Math.floor(steps + 1e-9) : Math.round(steps + 1e-9);
  return Math.round(rounded * increment * 100) / 100;
}

function formatNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(roundTo(value, 2));
}

function formatSets(sets: readonly HistorySet[], unit: "lb" | "kg"): string {
  if (sets.length === 0) return "";
  const reps = sets.map((set) => set.reps);
  const minReps = Math.min(...reps);
  const maxReps = Math.max(...reps);
  const repsText = minReps === maxReps ? `${minReps}` : `${minReps}-${maxReps}`;
  const weight = Math.max(...sets.map((set) => set.weight));
  if (weight <= 0) return `${sets.length}x${repsText} bodyweight`;
  return `${sets.length}x${repsText} @ ${formatNumber(weight)} ${unit}`;
}

export function suggestLoad(
  exerciseId: string,
  history: readonly HistorySession[],
  tags: Readonly<Record<string, ExerciseTags>>,
  role: PlanRole,
  unit: "lb" | "kg",
  today: string,
  exerciseName?: string,
): LoadSuggestion {
  const tag = tags[exerciseId];
  const equipment: Equipment = tag?.equipment ?? "other";
  const isBodyweight = equipment === "bodyweight";
  const defaultRange: readonly [number, number] = PLANNER_CONFIG.repRanges[role];
  const base: Omit<LoadSuggestion, "repMin" | "repMax" | "weight" | "loadSource" | "loadReason" | "lastPerformance" | "e1rmEstimate"> = {
    exerciseId,
    ...(exerciseName !== undefined ? { exerciseName } : {}),
    sets: PLANNER_CONFIG.defaultSets[role],
    weightUnit: unit,
  };

  const allSessions: ExerciseSession[] = [];
  for (const session of history) {
    const exercise = session.exercises.find((item) => item.exerciseId === exerciseId);
    if (!exercise) continue;
    const workingSets = workingSetsFor(exercise.sets);
    if (workingSets.length === 0) continue;
    allSessions.push({
      workoutId: session.workoutId,
      date: session.date,
      daysAgo: daysBetween(today, session.date),
      workingSets,
    });
  }
  allSessions.sort(
    (a, b) => parseDateMs(b.date) - parseDateMs(a.date) || a.workoutId.localeCompare(b.workoutId),
  );

  const lookback = allSessions.filter((session) => session.daysAgo <= PLANNER_CONFIG.lookbackDays.loads);
  const latest = lookback[0] ?? null;

  // Rep range from history (3+ sessions) or the role's fixed range.
  let repMin: number = defaultRange[0];
  let repMax: number = defaultRange[1];
  let lastSession: ExerciseSession | null = null;
  if (lookback.length >= 3) {
    const recent = lookback[0];
    if (recent) {
      const med = median(recent.workingSets.map((set) => set.reps));
      if (med !== null) {
        repMin = clamp(Math.floor(med - 2), 3, 20);
        repMax = clamp(Math.ceil(med + 2), 3, 20);
        if (repMin > repMax) repMin = repMax;
      }
    }
  } else if (lookback[0]) {
    // With 1-2 recent sessions the role range stays fixed.
    repMin = defaultRange[0];
    repMax = defaultRange[1];
  }

  if (!latest) {
    if (isBodyweight) {
      return {
        ...base,
        repMin,
        repMax,
        weight: null,
        loadSource: "bodyweight",
        loadReason: "Bodyweight exercise — use your body weight and aim to add reps.",
        lastPerformance: null,
        e1rmEstimate: null,
      };
    }
    return {
      ...base,
      repMin,
      repMax,
      weight: null,
      loadSource: "athlete_choice",
      loadReason: "No recent history — pick a weight you could lift for about 2 more reps.",
      lastPerformance: null,
      e1rmEstimate: null,
    };
  }

  lastSession = latest;
  const lastSets = latest.workingSets;
  const lastSummary = formatSets(lastSets, unit);
  const lastPerformance = {
    date: toDateOnly(latest.date),
    summary: lastSummary,
  };

  // Epley e1RM on the best working set in the lookback window.
  let bestE1rm: number | null = null;
  for (const session of lookback) {
    for (const set of session.workingSets) {
      if (set.weight <= 0) continue;
      const e1rm = set.weight * (1 + set.reps / 30);
      if (bestE1rm === null || e1rm > bestE1rm) bestE1rm = e1rm;
    }
  }
  const e1rmEstimate = bestE1rm === null ? null : roundTo(bestE1rm, 1);

  if (isBodyweight) {
    return {
      ...base,
      repMin,
      repMax,
      weight: null,
      loadSource: "bodyweight",
      loadReason: `Bodyweight exercise — last time ${lastSummary}. Add reps when it feels easy.`,
      lastPerformance,
      e1rmEstimate,
    };
  }

  const increment = incrementFor(unit, equipment);
  const heaviestEver = allSessions.reduce(
    (max, session) =>
      Math.max(max, ...session.workingSets.map((set) => set.weight)),
    0,
  );
  const maxAllowed = heaviestEver + increment;

  const topWeight = Math.max(...lastSets.map((set) => set.weight));
  const allSameWeight = lastSets.every((set) => Math.abs(set.weight - topWeight) <= 0.01);
  const allAtRepMax = allSameWeight && lastSets.every((set) => set.reps >= repMax);
  const anyBelowRepMin = lastSets.some((set) => set.reps < repMin);
  const days = latest.daysAgo;

  let weight: number;
  let loadSource: LoadSuggestion["loadSource"];
  let loadReason: string;

  if (days >= PLANNER_CONFIG.gapDays.deload1) {
    const deepGap = days >= PLANNER_CONFIG.gapDays.deload2;
    const factor = deepGap
      ? PLANNER_CONFIG.gapLoadFactor.deload2
      : PLANNER_CONFIG.gapLoadFactor.deload1;
    weight = roundToIncrement(topWeight * factor, increment, "down");
    loadSource = "deload_after_gap";
    loadReason = `Last session was ${days} days ago → ease back ${deepGap ? "20%" : "10%"} to ${formatNumber(weight)} ${unit}`;
  } else if (allAtRepMax) {
    weight = roundTo(topWeight + increment, 2);
    loadSource = "progression";
    loadReason = `Last time ${lastSummary}, all reps done → +${formatNumber(increment)} ${unit}`;
  } else if (anyBelowRepMin) {
    weight = roundTo(topWeight, 2);
    loadSource = "repeat";
    loadReason = `Last time ${lastSummary}, some reps below ${repMin} → keep ${formatNumber(weight)} ${unit}`;
  } else {
    weight = roundTo(topWeight, 2);
    loadSource = "repeat";
    loadReason = `Last time ${lastSummary}, aim to add reps at ${formatNumber(weight)} ${unit}`;
  }

  // Never more than the heaviest working weight ever + one increment.
  if (weight > maxAllowed + 1e-9) {
    weight = roundTo(maxAllowed, 2);
  }

  return {
    ...base,
    repMin,
    repMax,
    weight,
    loadSource,
    loadReason,
    lastPerformance,
    e1rmEstimate,
  };
}

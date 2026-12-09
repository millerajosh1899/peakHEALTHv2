/**
 * AD-11 weight prefill and set-type defaulting. Pure: no React, no database.
 *
 * Weight prefill: "a new set of type T on exercise E gets its weight (and plate
 * config) from the **first set of type T** in the most recent previous completed
 * workout with E. Prefer the same gym; if there isn't one, use any gym. If
 * nothing is found, copy the previous set in the current exercise. If that's
 * empty too, leave the field blank."
 *
 * Set type default: "a new set copies the type of the previous set in that
 * exercise. The first set defaults to a warm-up" — see `warmupSetTypeId`.
 */
import type { PlateConfig } from "@/lib/db-types";

/** One qualifying prior set, flattened with the context needed to rank it. */
export interface PriorSetCandidate {
  setTypeId: string;
  weight: number;
  reps: number;
  plateConfig: PlateConfig | null;
  /** The gym of the workout this set belongs to (null when none was recorded). */
  gymId: string | null;
  /** `workouts.started_at` of the workout this set belongs to. */
  workoutStartedAt: string;
  /** `workout_exercises.position` — which exercise in that workout. */
  workoutExercisePosition: number;
  /** `sets.position` — which set of that exercise. */
  setPosition: number;
}

/**
 * Compare two candidates so the "best" one sorts first.
 *
 * Most recent workout wins; within a workout, the earlier exercise then the
 * earlier set wins — that is what makes it the *first* set of type T.
 */
function compareCandidates(a: PriorSetCandidate, b: PriorSetCandidate): number {
  if (a.workoutStartedAt !== b.workoutStartedAt) {
    // ISO UTC strings compare correctly as strings, and newest wins.
    return a.workoutStartedAt < b.workoutStartedAt ? 1 : -1;
  }
  if (a.workoutExercisePosition !== b.workoutExercisePosition) {
    return a.workoutExercisePosition - b.workoutExercisePosition;
  }
  return a.setPosition - b.setPosition;
}

/**
 * The set to copy weight and plate config from, or undefined when nothing
 * matches (the caller then falls back to the previous set in the current
 * exercise, and finally to a blank field).
 */
export function pickPrefillSet({
  candidates,
  setTypeId,
  currentGymId,
}: {
  candidates: PriorSetCandidate[];
  setTypeId: string;
  currentGymId: string | null;
}): PriorSetCandidate | undefined {
  const matchingType = candidates.filter(
    (candidate) => candidate.setTypeId === setTypeId,
  );
  if (matchingType.length === 0) return undefined;

  // Prefer the same gym...
  if (currentGymId !== null) {
    const sameGym = matchingType.filter((candidate) => candidate.gymId === currentGymId);
    if (sameGym.length > 0) return [...sameGym].sort(compareCandidates)[0];
  }

  // ...otherwise fall back to any gym.
  return [...matchingType].sort(compareCandidates)[0];
}

/**
 * The exercise's very first set in its most recent completed workout, preferring
 * the current gym. Unlike `pickPrefillSet`, it does not filter by set type — the
 * first set is usually a warm-up, but when history only has working sets the
 * first set still wins. This is what the plate calculator pre-populates with.
 */
export function pickFirstSetOfExercise({
  candidates,
  currentGymId,
}: {
  candidates: PriorSetCandidate[];
  currentGymId: string | null;
}): PriorSetCandidate | undefined {
  if (candidates.length === 0) return undefined;

  // Prefer the same gym...
  if (currentGymId !== null) {
    const sameGym = candidates.filter((candidate) => candidate.gymId === currentGymId);
    if (sameGym.length > 0) return [...sameGym].sort(compareCandidates)[0];
  }

  // ...otherwise fall back to any gym.
  return [...candidates].sort(compareCandidates)[0];
}

/** The fields the set-type defaulting rules need from a `SetType` row. */
export interface SetTypeLike {
  id: string;
  name: string;
  counts_for_prs: boolean;
  sort_order: number;
}

/**
 * The set type an exercise's **first** set starts on: a warm-up.
 *
 * Prefers a type the user named for warm-ups, then the first type that does not
 * count for PRs (the seed's "Warm-up"), then whatever is configured first. An
 * empty string means the user has no set types at all.
 */
export function warmupSetTypeId(setTypes: readonly SetTypeLike[]): string {
  const ordered = [...setTypes].sort((a, b) => a.sort_order - b.sort_order);
  const named = ordered.find((type) => /warm[\s-]*up/i.test(type.name));
  const nonPr = ordered.find((type) => !type.counts_for_prs);
  return (named ?? nonPr ?? ordered[0])?.id ?? "";
}

/**
 * The set type a **planned** set starts on: the first type that counts for PRs
 * (the seed's "Working Set"), so a planned set is never a warm-up.
 *
 * Falls back to the first configured type, then to an empty string.
 */
export function workingSetTypeId(setTypes: readonly SetTypeLike[]): string {
  const ordered = [...setTypes].sort((a, b) => a.sort_order - b.sort_order);
  const working = ordered.find((type) => type.counts_for_prs);
  return (working ?? ordered[0])?.id ?? "";
}

/**
 * Which set type a new set should use.
 *
 * Copies the previous set in this exercise. A first set takes `firstSetTypeId`,
 * which callers pass from `warmupSetTypeId`.
 */
export function defaultSetTypeId(
  previousSetInExercise: { setTypeId: string } | undefined,
  firstSetTypeId: string,
): string {
  return previousSetInExercise?.setTypeId ?? firstSetTypeId;
}

export interface PrefillResult {
  weight: number | "";
  reps: number | "";
  plateConfig: PlateConfig | null;
}

/**
 * Resolve the full prefill for a new set, applying the documented fallback
 * chain: previous workout of the same type -> previous set in this exercise ->
 * blank.
 */
export function resolvePrefill({
  candidates,
  setTypeId,
  currentGymId,
  previousSetInExercise,
}: {
  candidates: PriorSetCandidate[];
  setTypeId: string;
  currentGymId: string | null;
  previousSetInExercise?: { weight: number; reps: number; plateConfig: PlateConfig | null };
}): PrefillResult {
  const fromHistory = pickPrefillSet({ candidates, setTypeId, currentGymId });

  if (fromHistory) {
    return {
      weight: fromHistory.weight,
      reps: fromHistory.reps,
      plateConfig: fromHistory.plateConfig,
    };
  }

  if (previousSetInExercise) {
    return {
      weight: previousSetInExercise.weight,
      reps: previousSetInExercise.reps,
      plateConfig: previousSetInExercise.plateConfig,
    };
  }

  return { weight: "", reps: "", plateConfig: null };
}

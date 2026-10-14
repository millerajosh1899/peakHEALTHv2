/**
 * PR engine core (brief §9). **Pure**: no React, no database, no clock.
 *
 * Follows the §9 pseudocode literally:
 *
 *   dominates(A, B) := A.weight >= B.weight && A.reps >= B.reps
 *
 *   for s in orderedQualifyingSets(exercise, scope):
 *     active = records.filter(r => !r.retired_at)
 *     exact  = active.find(r => r.weight == s.weight && r.reps == s.reps)
 *     if exact: exact.last_matched_* = s; continue              # PR-7
 *     if active.some(r => dominates(r, s)): continue            # PR-2
 *     isWeightPR = active.length == 0 || s.weight > max(active.weight)  # PR-5/8
 *     rec = newRecord(s, isWeightPR)                            # PR-3/4
 *     for r in active where dominates(s, r):                    # PR-6
 *         r.retired_at = s.date; r.replaced_by_id = rec.id
 *     records.push(rec)
 *
 * `docs/SYSTEM_DESIGN.md` §8 has the narrative, including why 105x6 is a Rep PR
 * only (§8.2).
 */
import type { ExerciseType, PrRecord } from "@/lib/db-types";
import { newId } from "@/lib/ids";

/** The only scope value that is not a gym id (AD-11). */
export const OVERALL_SCOPE = "overall";

/**
 * The minimal set shape the engine needs. Callers flatten their rows into this,
 * which is what keeps the engine independent of Dexie's schema.
 */
export interface PrSetFact {
  setId: string;
  weight: number;
  reps: number;
  /** Timestamp recorded on the resulting record (PR-15). */
  achievedAt: string;
  /** Ordering key 1: `workouts.started_at` (PR-9). */
  workoutStartedAt: string;
  /** Ordering key 2: `workout_exercises.position` (PR-9). */
  workoutExercisePosition: number;
  /** Ordering key 3: `sets.position` (PR-9). */
  setPosition: number;
}

/** AD-11: the four conditions a set must meet to be eligible for a PR. */
export function isQualifyingSet(input: {
  completed: boolean;
  reps: number;
  exerciseType: ExerciseType;
  countsForPrs: boolean;
}): boolean {
  return (
    input.completed && input.exerciseType === "weight" && input.reps >= 1 && input.countsForPrs
  );
}

/** Weights are stored as `numeric`; compare with a tolerance, not `===`. */
function sameWeight(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/** PR-6: A dominates B when it is at least as heavy for at least as many reps. */
export function dominates(
  a: Pick<PrRecord, "weight" | "reps">,
  b: Pick<PrSetFact, "weight" | "reps">,
): boolean {
  return a.weight >= b.weight && a.reps >= b.reps;
}

/** PR-9: workout start, then exercise position, then set position. */
export function compareSetFacts(a: PrSetFact, b: PrSetFact): number {
  if (a.workoutStartedAt !== b.workoutStartedAt) {
    return a.workoutStartedAt < b.workoutStartedAt ? -1 : 1;
  }
  if (a.workoutExercisePosition !== b.workoutExercisePosition) {
    return a.workoutExercisePosition - b.workoutExercisePosition;
  }
  return a.setPosition - b.setPosition;
}

/**
 * Build one board (one exercise, one scope) from the exercise's full history.
 *
 * PR-12: a rebuild replaces the exercise's records wholesale, so this returns the
 * complete list — active records **and** retired history (PR-13).
 */
export function buildBoard({
  exerciseId,
  scope,
  sets,
  makeId = newId,
}: {
  exerciseId: string;
  scope: string;
  sets: PrSetFact[];
  /** Injected so tests are deterministic; defaults to `crypto.randomUUID`. */
  makeId?: () => string;
}): PrRecord[] {
  const ordered = [...sets].sort(compareSetFacts);
  const records: PrRecord[] = [];

  for (const set of ordered) {
    const active = records.filter((record) => record.retired_at === null);

    // PR-7: an exact match is not a PR; it refreshes the record's last match.
    const exact = active.find(
      (record) => sameWeight(record.weight, set.weight) && record.reps === set.reps,
    );
    if (exact) {
      exact.last_matched_set_id = set.setId;
      exact.last_matched_at = set.achievedAt;
      continue;
    }

    // PR-2: a record that beats or equals this set means it is not a PR.
    if (active.some((record) => dominates(record, set))) continue;

    // PR-5 / PR-8: strictly heavier than every weight currently on the board.
    const maxActiveWeight = active.reduce(
      (max, record) => Math.max(max, record.weight),
      Number.NEGATIVE_INFINITY,
    );
    const isWeightPr = active.length === 0 || set.weight > maxActiveWeight;

    // PR-3 / PR-4: every PR is stored and labelled as weight x reps.
    const record: PrRecord = {
      id: makeId(),
      user_id: "local",
      created_at: set.achievedAt,
      updated_at: set.achievedAt,
      deleted_at: null,
      // D-18: PR records are derived and always live, but carry the flag anyway.
      deleted: 0,
      exercise_id: exerciseId,
      scope,
      weight: set.weight,
      reps: set.reps,
      set_id: set.setId,
      achieved_at: set.achievedAt,
      // PR-15: falls back to the first occurrence until it is matched again.
      last_matched_set_id: set.setId,
      last_matched_at: set.achievedAt,
      is_weight_pr: isWeightPr,
      retired_at: null,
      replaced_by_id: null,
    };

    // PR-6: retire everything this set beats or equals, keeping the original date.
    for (const other of active) {
      if (dominates(set, other)) {
        other.retired_at = set.achievedAt;
        other.replaced_by_id = record.id;
      }
    }

    records.push(record);
  }

  return records;
}

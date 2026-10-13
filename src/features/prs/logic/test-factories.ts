/**
 * Shared factories for the PR engine tests.
 *
 * Not a `.test.ts` file, so Vitest does not collect it as a suite.
 */
import type { PrSetFact } from "./buildBoard";

/** Deterministic id factory so assertions can reference records by id. */
export function counterFactory(prefix = "rec"): () => string {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

/** A qualifying set fact. Defaults put everything in one workout, in order. */
export function fact(
  setId: string,
  weight: number,
  reps: number,
  overrides: Partial<PrSetFact> = {},
): PrSetFact {
  return {
    setId,
    weight,
    reps,
    achievedAt: "2026-03-01T10:00:00.000Z",
    workoutStartedAt: "2026-03-01T10:00:00.000Z",
    workoutExercisePosition: 0,
    setPosition: 0,
    ...overrides,
  };
}

/** A set on a later date, which is the common case in these tests. */
export function factOn(
  setId: string,
  weight: number,
  reps: number,
  date: string,
  overrides: Partial<PrSetFact> = {},
): PrSetFact {
  return fact(setId, weight, reps, {
    achievedAt: `${date}T10:00:00.000Z`,
    workoutStartedAt: `${date}T10:00:00.000Z`,
    ...overrides,
  });
}

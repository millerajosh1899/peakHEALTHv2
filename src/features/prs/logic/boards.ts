/**
 * Board helpers built on the pure engine: which scopes exist, and how records
 * are labelled and queried.
 */
import type { PrRecord } from "@/lib/db-types";
import { newId } from "@/lib/ids";
import { buildBoard, OVERALL_SCOPE, type PrSetFact } from "./buildBoard";

/** A set fact plus the gym it happened at, used to decide the scopes. */
export interface ScopedSetFact extends PrSetFact {
  gymId: string | null;
  /** True when the workout used the "Other" free-text gym (AD-11). */
  gymIsOther?: boolean;
}

/**
 * Which boards an exercise needs: Overall, plus one per gym in its history.
 *
 * AD-11: "Workouts with no gym or an 'Other' free-text gym count toward Overall
 * only."
 */
export function scopesForSets(sets: ScopedSetFact[]): string[] {
  const scopes = new Set<string>([OVERALL_SCOPE]);
  for (const set of sets) {
    if (set.gymId && !set.gymIsOther) scopes.add(set.gymId);
  }
  return [...scopes];
}

/**
 * Build every board for one exercise: Overall and one per gym (AD-11, PR-1).
 *
 * Both scopes run the *same* algorithm over a filtered set list, so they can
 * never disagree about what a PR is.
 */
export function buildBoardsForExercise({
  exerciseId,
  sets,
  makeId = newId,
}: {
  exerciseId: string;
  sets: ScopedSetFact[];
  makeId?: () => string;
}): PrRecord[] {
  const records: PrRecord[] = [];

  for (const scope of scopesForSets(sets)) {
    const scoped =
      scope === OVERALL_SCOPE
        ? sets
        : sets.filter((set) => set.gymId === scope && !set.gymIsOther);

    records.push(...buildBoard({ exerciseId, scope, sets: scoped, makeId }));
  }

  return records;
}

/** A record is active when it has not been retired. */
export function isActive(record: Pick<PrRecord, "retired_at">): boolean {
  return record.retired_at === null;
}

/** The active records of a board, heaviest first — the Pareto frontier. */
export function activeRecords(records: PrRecord[]): PrRecord[] {
  return records
    .filter(isActive)
    .sort((a, b) => b.weight - a.weight || b.reps - a.reps);
}

/**
 * PR-4 / PR-5 labels for a record.
 *
 * Every PR is a Rep PR at its weight (PR-4); the Weight PR label is additional
 * (PR-5), so one set can carry both.
 */
export function prLabels(record: Pick<PrRecord, "is_weight_pr">): string[] {
  return record.is_weight_pr ? ["Weight PR", "Rep PR"] : ["Rep PR"];
}

/** PR-14: the records a given set created, for the live alert and row badge. */
export function recordsForSet(records: PrRecord[], setId: string): PrRecord[] {
  return records.filter((record) => record.set_id === setId);
}

/** A short human summary, e.g. "Weight PR + Rep PR · 225 × 5". */
export function describeRecords(
  records: PrRecord[],
  scopes: { scope: string; label: string }[],
): string {
  if (records.length === 0) return "";
  const labels = [...new Set(records.flatMap((record) => prLabels(record)))].join(" + ");
  const scopeLabels = [
    ...new Set(
      records.map(
        (record) => scopes.find((entry) => entry.scope === record.scope)?.label ?? record.scope,
      ),
    ),
  ].join(", ");
  const { weight, reps } = records[0];
  return `${labels} · ${weight} × ${reps} (${scopeLabels})`;
}

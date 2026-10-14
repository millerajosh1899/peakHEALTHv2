/**
 * PR persistence (AD-3, PR-11, PR-12).
 *
 * `pr_records` is derived data and is **never synced**. A rebuild replaces an
 * exercise's records wholesale, so there is no incremental-update path to get
 * wrong.
 */
import type {
  Exercise,
  PrRecord,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import { db } from "@/lib/db";
import { isQualifyingSet } from "./logic/buildBoard";
import { buildBoardsForExercise, type ScopedSetFact } from "./logic/boards";

/** Everything a board build needs, read once so it can be shared across exercises. */
interface BoardContext {
  linkById: Map<string, WorkoutExercise>;
  workoutById: Map<string, Workout>;
  countsForPrs: Set<string>;
}

/**
 * Turn an exercise's raw sets into the facts the board builder consumes,
 * dropping anything that cannot qualify (PR-9).
 */
function toFacts(
  exercise: Exercise,
  sets: WorkoutSet[],
  context: BoardContext,
): ScopedSetFact[] {
  const facts: ScopedSetFact[] = [];

  for (const set of sets) {
    const link = context.linkById.get(set.workout_exercise_id);
    const workout = link ? context.workoutById.get(link.workout_id) : undefined;
    if (!link || !workout) continue;

    if (
      !isQualifyingSet({
        completed: set.completed,
        reps: set.reps,
        exerciseType: exercise.type,
        countsForPrs: context.countsForPrs.has(set.set_type_id),
      })
    ) {
      continue;
    }

    facts.push({
      setId: set.id,
      weight: set.weight,
      reps: set.reps,
      // The workout's start, not `completed_at`.
      //
      // A set completed after midnight would otherwise be dated a day later than
      // the workout every other screen shows, and a PR's date must agree with the
      // `day` the analytics dashboards bucket on. Imported sets have no
      // `completed_at` at all, so this also removes a branch.
      achievedAt: workout.started_at,
      workoutStartedAt: workout.started_at,
      workoutExercisePosition: link.position,
      setPosition: set.position,
      gymId: workout.gym_id,
      gymIsOther: workout.gym_id === null && Boolean(workout.gym_other),
    });
  }

  return facts;
}

/** Read the shared lookups once. */
async function loadContext(): Promise<BoardContext> {
  const [links, workouts, setTypes] = await Promise.all([
    db.workout_exercises.filter((row) => row.deleted_at === null).toArray(),
    db.workouts.filter((row) => row.deleted_at === null).toArray(),
    db.set_types.filter((row) => row.deleted_at === null).toArray(),
  ]);

  return {
    linkById: new Map(links.map((link) => [link.id, link])),
    workoutById: new Map(workouts.map((workout) => [workout.id, workout])),
    countsForPrs: new Set(
      setTypes.filter((type) => type.counts_for_prs).map((type) => type.id),
    ),
  };
}

/** Rebuild the boards for one exercise from its entire history (PR-11). */
export async function rebuildBoardsForExercise(exerciseId: string): Promise<PrRecord[]> {
  const exercise = await db.exercises.get(exerciseId);
  if (!exercise) return [];

  const context = await loadContext();

  const linkIds = new Set(
    [...context.linkById.values()]
      .filter((link) => link.exercise_id === exerciseId)
      .map((link) => link.id),
  );

  const sets =
    linkIds.size === 0
      ? []
      : await db.sets
          .filter((row) => row.deleted_at === null && linkIds.has(row.workout_exercise_id))
          .toArray();

  const records = buildBoardsForExercise({
    exerciseId,
    sets: toFacts(exercise, sets, context),
  });

  await db.transaction("rw", db.pr_records, async () => {
    await db.pr_records.where("exercise_id").equals(exerciseId).delete();
    if (records.length > 0) await db.pr_records.bulkPut(records);
  });

  return records;
}

/** Rebuild several exercises, e.g. after an import or a sync pull (PR-11). */
export async function rebuildBoardsForExercises(exerciseIds: string[]): Promise<void> {
  const unique = [...new Set(exerciseIds)];
  for (const exerciseId of unique) {
    await rebuildBoardsForExercise(exerciseId);
  }
}

/**
 * Rebuild every board in one pass (PR-11). Returns the number of records written.
 *
 * Deliberately **not** a loop over `rebuildBoardsForExercise`: that re-reads every
 * set for every exercise, which is O(exercises × sets). On the real 2.5 MB backup
 * (228 exercises, 8,296 sets) the loop took **38 seconds**; reading once, grouping
 * by exercise and writing in a single transaction takes well under a second.
 */
export async function rebuildAllBoards(): Promise<number> {
  const context = await loadContext();

  const [exercises, sets] = await Promise.all([
    db.exercises.filter((row) => row.deleted_at === null).toArray(),
    db.sets.filter((row) => row.deleted_at === null).toArray(),
  ]);

  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));

  // Group the sets by exercise in a single pass over `sets`.
  const setsByExercise = new Map<string, WorkoutSet[]>();
  for (const set of sets) {
    const link = context.linkById.get(set.workout_exercise_id);
    if (!link) continue;

    const bucket = setsByExercise.get(link.exercise_id);
    if (bucket) bucket.push(set);
    else setsByExercise.set(link.exercise_id, [set]);
  }

  const records: PrRecord[] = [];
  for (const [exerciseId, exerciseSets] of setsByExercise) {
    const exercise = exerciseById.get(exerciseId);
    if (!exercise) continue;
    records.push(
      ...buildBoardsForExercise({ exerciseId, sets: toFacts(exercise, exerciseSets, context) }),
    );
  }

  await db.transaction("rw", db.pr_records, async () => {
    await db.pr_records.clear();
    if (records.length > 0) await db.pr_records.bulkPut(records);
  });

  return records.length;
}

/** Every record for an exercise, including retired history (PR-13). */
export async function listRecordsForExercise(exerciseId: string): Promise<PrRecord[]> {
  return db.pr_records.where("exercise_id").equals(exerciseId).toArray();
}

/** The active records for one exercise and scope — the board. */
export async function listActiveRecords(
  exerciseId: string,
  scope: string,
): Promise<PrRecord[]> {
  const records = await db.pr_records
    .filter(
      (record) =>
        record.exercise_id === exerciseId &&
        record.scope === scope &&
        record.retired_at === null,
    )
    .toArray();
  return records.sort((a, b) => b.weight - a.weight || b.reps - a.reps);
}

/** All active records for an exercise across every scope. */
export async function listActiveRecordsForExercise(
  exerciseId: string,
): Promise<PrRecord[]> {
  return db.pr_records
    .filter((record) => record.exercise_id === exerciseId && record.retired_at === null)
    .toArray();
}

/**
 * Which records a set created, keyed by set id.
 *
 * PR-12: set labels are **never stored on the set** — they are looked up here, so
 * historical labels update automatically after a rebuild.
 */
export async function listRecordsBySetId(): Promise<Map<string, PrRecord[]>> {
  const records = await db.pr_records.toArray();
  const bySetId = new Map<string, PrRecord[]>();
  for (const record of records) {
    const list = bySetId.get(record.set_id) ?? [];
    list.push(record);
    bySetId.set(record.set_id, list);
  }
  return bySetId;
}

/** Records created by a specific set (used for the live alert, PR-14). */
export async function listRecordsForSet(setId: string): Promise<PrRecord[]> {
  return db.pr_records.where("set_id").equals(setId).toArray();
}

/** Delete every record for an exercise. Used when an exercise is removed. */
export async function deleteRecordsForExercise(exerciseId: string): Promise<void> {
  await db.pr_records.where("exercise_id").equals(exerciseId).delete();
}

/** How many records exist in total. Surfaced in Data Management. */
export async function countRecords(): Promise<number> {
  return db.pr_records.count();
}

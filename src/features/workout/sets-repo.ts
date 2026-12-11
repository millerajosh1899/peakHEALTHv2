/**
 * Workout exercises and sets (§7.3, §7.7). AD-4: the only place that writes
 * `workout_exercises` and `sets`.
 */
import type { PlateConfig, SetType, WorkoutExercise, WorkoutSet } from "@/lib/db-types";
import { createSetType, listSetTypes } from "@/features/set-types";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/dates";
import { newId } from "@/lib/ids";
import { getLive, listLiveForKeys, putRow, reorder, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";
import { nameEquals } from "@/lib/sort";

const LINKS = "workout_exercises";
const SETS = "sets";

// ----------------------------------------------------------- workout exercises

/** The workout's exercises in order. */
export async function listWorkoutExercises(workoutId: string): Promise<WorkoutExercise[]> {
  const links = await db.workout_exercises
    .where("workout_id")
    .equals(workoutId)
    .and((row) => row.deleted === 0)
    .toArray();
  return links.sort((a, b) => a.position - b.position);
}

export const getWorkoutExercise = (
  id: string,
): Promise<WorkoutExercise | undefined> => getLive(db.workout_exercises, id);

/** Append an exercise to the end of the workout. */
export async function addExerciseToWorkout(
  workoutId: string,
  exerciseId: string,
): Promise<WorkoutExercise> {
  const existing = await listWorkoutExercises(workoutId);
  const link = {
    ...newRow(),
    workout_id: workoutId,
    exercise_id: exerciseId,
    position: existing.length,
    superset_id: null,
    notes: "",
  } as WorkoutExercise;

  return putRow(db.workout_exercises, LINKS, link);
}

/**
 * §7.3: removing an exercise also removes its sets.
 *
 * The confirmation for an exercise with completed sets is the caller's job — the
 * repo just performs the delete.
 */
export async function removeWorkoutExercise(workoutExerciseId: string): Promise<void> {
  const link = await getLive(db.workout_exercises, workoutExerciseId);
  if (!link) return;
  const sets = await listSets(workoutExerciseId);

  await db.transaction("rw", db.workout_exercises, db.sets, db.outbox, db.meta, async () => {
    for (const set of sets) await softDeleteRowById(db.sets, SETS, set.id);
    await softDeleteRowById(db.workout_exercises, LINKS, workoutExerciseId);

    // §7.3: a superset needs at least two exercises; dropping below that dissolves it.
    if (link.superset_id !== null) {
      const remaining = await db.workout_exercises
        .where("superset_id")
        .equals(link.superset_id)
        .and((row) => row.deleted === 0)
        .toArray();
      if (remaining.length < 2) {
        for (const row of remaining) {
          await putRow(db.workout_exercises, LINKS, { ...row, superset_id: null });
        }
      }
    }
  });
}

/** Persist a new exercise order, writing `position` from the array index. */
export async function reorderWorkoutExercises(
  ordered: WorkoutExercise[],
): Promise<void> {
  await reorder(db.workout_exercises, LINKS, ordered, (row, index) => ({
    ...row,
    position: index,
  }));
}

/** Update the workout-specific notes on an exercise (§7.3). */
export async function updateWorkoutExerciseNotes(
  id: string,
  notes: string,
): Promise<void> {
  const current = await getLive(db.workout_exercises, id);
  if (!current) return;
  await putRow(db.workout_exercises, LINKS, { ...current, notes });
}

// ---------------------------------------------------------------------- sets

/** The sets of one workout exercise, in order. */
export async function listSets(workoutExerciseId: string): Promise<WorkoutSet[]> {
  const sets = await db.sets
    .where("workout_exercise_id")
    .equals(workoutExerciseId)
    .and((row) => row.deleted === 0)
    .toArray();
  return sets.sort((a, b) => a.position - b.position);
}

/** Every live set belonging to a workout, across all of its exercises. */
export async function listSetsForWorkout(workoutId: string): Promise<WorkoutSet[]> {
  const links = await listWorkoutExercises(workoutId);
  const linkIds = new Set(links.map((link) => link.id));
  if (linkIds.size === 0) return [];

  const sets = await listLiveForKeys(db.sets, "workout_exercise_id", [...linkIds]);
  return sets.sort((a, b) => a.position - b.position);
}

export const getSet = (id: string): Promise<WorkoutSet | undefined> => getLive(db.sets, id);

export interface NewSetInput {
  workoutExerciseId: string;
  setTypeId: string;
  weight: number;
  reps: number;
  durationSeconds?: number | null;
  distance?: number | null;
  speed?: number | null;
  plateConfig?: PlateConfig | null;
  /** Planner P4.4: the plan's rep range, when this set came from a plan. */
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
}

/** Append a set to a workout exercise. New sets start incomplete. */
export async function addSet(input: NewSetInput): Promise<WorkoutSet> {
  const existing = await listSets(input.workoutExerciseId);

  const set = {
    ...newRow(),
    workout_exercise_id: input.workoutExerciseId,
    position: existing.length,
    set_type_id: input.setTypeId,
    weight: input.weight,
    reps: input.reps,
    duration_seconds: input.durationSeconds ?? null,
    distance: input.distance ?? null,
    speed: input.speed ?? null,
    completed: false,
    completed_at: null,
    plate_config: input.plateConfig ?? null,
    target_reps_min: input.targetRepsMin ?? null,
    target_reps_max: input.targetRepsMax ?? null,
  } as WorkoutSet;

  return putRow(db.sets, SETS, set);
}

/**
 * Patch a set.
 *
 * §7.3: "If an exercise was complete and you add a set, it goes back to
 * incomplete" — that is naturally true here because a new set starts incomplete,
 * and `isExerciseComplete` requires every set to be complete.
 */
export async function updateSet(
  id: string,
  patch: Partial<Omit<WorkoutSet, "id" | "created_at" | "user_id" | "deleted_at">>,
): Promise<WorkoutSet | undefined> {
  const current = await getLive(db.sets, id);
  if (!current) return undefined;
  return putRow(db.sets, SETS, { ...current, ...patch });
}

/**
 * Mark a set complete or incomplete.
 *
 * `completed_at` is stamped on completion and cleared on un-completion, so the
 * history stays truthful.
 */
export async function setSetCompleted(
  id: string,
  completed: boolean,
): Promise<WorkoutSet | undefined> {
  return updateSet(id, {
    completed,
    completed_at: completed ? new Date().toISOString() : null,
  });
}

export async function deleteSet(id: string): Promise<void> {
  await softDeleteRowById(db.sets, SETS, id);
}

/** Persist a new set order within one exercise. */
export async function reorderSets(ordered: WorkoutSet[]): Promise<void> {
  await reorder(db.sets, SETS, ordered, (row, index) => ({ ...row, position: index }));
}

// ------------------------------------------------------------------- supersets

/** The shared set type superset rounds use; found or created by name (§7.3). */
async function ensureSuperSetType(): Promise<SetType> {
  const existing = (await listSetTypes()).find((type) => nameEquals(type.name, "Super Set"));
  return existing ?? (await createSetType("Super Set", true));
}

export interface CreateSupersetInput {
  workoutId: string;
  exerciseIds: string[];
  /** Rounds: this many sets are created on every exercise in the superset. */
  rounds: number;
  /** Starting weight for every set, already in stored lbs. Defaults to 0. */
  weight?: number;
  /** Starting reps for every set. Defaults to 0. */
  reps?: number;
}

/**
 * §7.3 create a superset: group the exercises and seed each with `rounds` sets
 * typed "Super Set". A superset deliberately gets **no** warm-up set.
 *
 * The setup's weight and reps fill every seeded set. The athlete can still edit
 * any set afterwards.
 */
export async function createSuperset(input: CreateSupersetInput): Promise<WorkoutExercise[]> {
  const exerciseIds = [...new Set(input.exerciseIds)];
  if (exerciseIds.length < 2) throw new Error("A superset needs at least two exercises");
  if (!Number.isInteger(input.rounds) || input.rounds < 1) {
    throw new Error("A superset needs at least one set");
  }

  const superSetType = await ensureSuperSetType();
  const existing = await listWorkoutExercises(input.workoutId);
  const groupId = newId();
  const base = existing.length;

  const links = exerciseIds.map(
    (exerciseId, index) =>
      ({
        ...newRow(),
        workout_id: input.workoutId,
        exercise_id: exerciseId,
        position: base + index,
        superset_id: groupId,
        notes: "",
      }) as WorkoutExercise,
  );

  const setRows: WorkoutSet[] = links.flatMap((link) =>
    Array.from(
      { length: input.rounds },
      (_, round) =>
        ({
          ...newRow(),
          workout_exercise_id: link.id,
          position: round,
          set_type_id: superSetType.id,
          weight: input.weight ?? 0,
          reps: input.reps ?? 0,
          duration_seconds: null,
          distance: null,
          speed: null,
          completed: false,
          completed_at: null,
          plate_config: null,
          target_reps_min: null,
          target_reps_max: null,
        }) as WorkoutSet,
    ),
  );

  await db.transaction("rw", db.workout_exercises, db.sets, db.outbox, db.meta, async () => {
    for (const link of links) await putRow(db.workout_exercises, LINKS, link);
    for (const set of setRows) await putRow(db.sets, SETS, set);
  });

  return links;
}

/**
 * Move a superset member up (`direction` -1) or down (+1) by swapping its
 * `position` with the neighbour, keeping the group consecutive.
 */
export async function moveSupersetMember(linkId: string, direction: -1 | 1): Promise<void> {
  const link = await getLive(db.workout_exercises, linkId);
  if (!link || link.superset_id === null) return;

  const members = (await listWorkoutExercises(link.workout_id)).filter(
    (row) => row.superset_id === link.superset_id,
  );
  const index = members.findIndex((row) => row.id === link.id);
  const target = members[index + direction];
  if (!target) return;

  await db.transaction("rw", db.workout_exercises, db.outbox, db.meta, async () => {
    await putRow(db.workout_exercises, LINKS, { ...link, position: target.position });
    await putRow(db.workout_exercises, LINKS, { ...target, position: link.position });
  });
}

/**
 * §7.3 mark a superset complete: stamp every remaining incomplete set. Returns
 * the exercise ids so the caller can rebuild their PR boards (PR-11).
 */
export async function completeSuperset(supersetId: string): Promise<string[]> {
  const links = await db.workout_exercises
    .where("superset_id")
    .equals(supersetId)
    .and((row) => row.deleted === 0)
    .toArray();
  const linkIds = links.map((link) => link.id);
  const sets = await listLiveForKeys(db.sets, "workout_exercise_id", linkIds);

  const timestamp = nowIso();
  await db.transaction("rw", db.sets, db.outbox, db.meta, async () => {
    for (const set of sets) {
      if (set.completed) continue;
      await putRow(db.sets, SETS, { ...set, completed: true, completed_at: timestamp });
    }
  });

  return [...new Set(links.map((link) => link.exercise_id))];
}

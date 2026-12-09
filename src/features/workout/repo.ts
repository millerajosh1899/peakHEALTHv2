/**
 * Workout lifecycle (§7.2, §7.3, §8.1, §8.3).
 *
 * AD-4: components never touch `db`; everything goes through these functions.
 */
import type { Workout } from "@/lib/db-types";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/dates";
import { getLive, listLiveForKeys, putRow, softDeleteRowById } from "@/lib/repo";
import { newRow } from "@/lib/row";
import { updateProfile } from "@/features/profile";
import { buildWorkoutTitle } from "./logic/title";
import { elapsedSeconds } from "./logic/timer";

const TABLE = "workouts";

/** §8.3: at most one workout may be `active` or `paused` at a time. */
export async function getActiveWorkout(): Promise<Workout | undefined> {
  // Index seek on `deleted` (D-18): useActiveWorkout calls this on every page.
  return db.workouts
    .where("deleted")
    .equals(0)
    .and((row) => row.status === "active" || row.status === "paused")
    .first();
}

export const getWorkout = (id: string): Promise<Workout | undefined> =>
  getLive(db.workouts, id);

export interface StartWorkoutInput {
  focusLabel: string;
  gymId: string | null;
  gymOther: string | null;
  splitDayId: string | null;
  /** Planner P4.4: the plan this workout came from, when it came from one. */
  planId?: string | null;
}

/**
 * §7.2: create a workout with `status='active'` and `started_at=now`, remember
 * the gym as `last_gym_id`, and return it so the caller can navigate to the live
 * screen. §8.3: refuses to create a second active workout.
 */
export async function startWorkout(input: StartWorkoutInput): Promise<Workout> {
  const existing = await getActiveWorkout();
  if (existing) {
    throw new Error("A workout is already in progress");
  }

  const startedAt = nowIso();
  const workout: Workout = {
    ...newRow(),
    title: buildWorkoutTitle(input.focusLabel, startedAt),
    status: "active",
    started_at: startedAt,
    ended_at: null,
    paused_at: null,
    paused_total_seconds: 0,
    // Unknown until the workout is finished (§7.8 renders null as an em dash).
    duration_seconds: null,
    gym_id: input.gymId,
    gym_other: input.gymOther,
    split_day_id: input.splitDayId,
    focus_label: input.focusLabel.trim() || "Custom",
    notes: "",
    plan_id: input.planId ?? null,
  } as Workout;

  await putRow(db.workouts, TABLE, workout);
  if (input.gymId) await updateProfile({ last_gym_id: input.gymId });

  return workout;
}

/** Patch a workout and queue it for sync. */
export async function updateWorkout(
  id: string,
  patch: Partial<Omit<Workout, "id" | "created_at" | "user_id">>,
): Promise<void> {
  const current = await db.workouts.get(id);
  if (!current) return;
  await putRow(db.workouts, TABLE, { ...current, ...patch });
}

/** §7.3: sets `status='paused'` and `paused_at=now`. */
export async function pauseWorkout(id: string): Promise<void> {
  const current = await getLive(db.workouts, id);
  if (!current || current.status === "paused") return;
  await putRow(db.workouts, TABLE, { ...current, status: "paused", paused_at: nowIso() });
}

/**
 * §7.3 Continue: "adds `now − paused_at` to `paused_total_seconds`, clears
 * `paused_at`, and sets `status='active'`."
 */
export async function resumeWorkout(id: string): Promise<void> {
  const current = await getLive(db.workouts, id);
  if (!current || !current.paused_at) return;

  const additional = Math.max(
    0,
    Math.floor((Date.parse(nowIso()) - Date.parse(current.paused_at)) / 1000),
  );

  await putRow(db.workouts, TABLE, {
    ...current,
    status: "active",
    paused_at: null,
    paused_total_seconds: current.paused_total_seconds + additional,
  });
}

/**
 * §7.3 Finish & Save: "sets `ended_at` and `duration_seconds = elapsed`, sets
 * `status='completed'`."
 *
 * The duration is the derived elapsed value, never a running counter, so it is
 * correct even if the app was closed mid-workout.
 */
export async function finishWorkout(id: string): Promise<Workout | undefined> {
  const current = await getLive(db.workouts, id);
  if (!current) return undefined;

  await putRow(db.workouts, TABLE, {
    ...current,
    status: "completed",
    ended_at: nowIso(),
    paused_at: null,
    duration_seconds: elapsedSeconds(current, new Date()),
  });

  return getWorkout(id);
}

/**
 * §7.7: deleting a workout soft-deletes the workout and its children, so a sync
 * pull cannot resurrect orphaned rows. PR rebuilds are the PR feature's job
 * (PR-11) and are triggered by the caller.
 */
export async function deleteWorkout(id: string): Promise<void> {
  const links = await db.workout_exercises
    .where("workout_id")
    .equals(id)
    .and((row) => row.deleted === 0)
    .toArray();

  const linkIds = links.map((link) => link.id);
  const sets = await listLiveForKeys(db.sets, "workout_exercise_id", linkIds);

  await db.transaction(
    "rw",
    db.workouts,
    db.workout_exercises,
    db.sets,
    db.outbox, db.meta,
    async () => {
      for (const set of sets) await softDeleteRowById(db.sets, "sets", set.id);
      for (const link of links) {
        await softDeleteRowById(db.workout_exercises, "workout_exercises", link.id);
      }
      await softDeleteRowById(db.workouts, TABLE, id);
    },
  );
}

/** Completed workouts, newest first. `limit` keeps the dashboard cheap. */
export async function listCompletedWorkouts(limit?: number): Promise<Workout[]> {
  const workouts = await db.workouts
    .where("deleted")
    .equals(0)
    .and((row) => row.status === "completed")
    .toArray();

  const sorted = workouts.sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
  return limit === undefined ? sorted : sorted.slice(0, limit);
}

/**
 * Lightweight completed-workout timestamps for the dashboard's streak and
 * "this month" tiles. Seeks the `status` index and returns only the two fields
 * those computations need, instead of materialising every live `Workout` row
 * (including the active/paused one) and filtering in memory.
 */
export async function listCompletedWorkoutDays(): Promise<
  Array<{ id: string; started_at: string }>
> {
  const rows = await db.workouts
    .where("status")
    .equals("completed")
    .and((row) => row.deleted === 0)
    .toArray();
  return rows.map(({ id, started_at }) => ({ id, started_at }));
}

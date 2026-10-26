"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Trophy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  MetricLabel,
  MetricValue,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfile } from "@/features/profile";
import { rebuildBoardsForExercises, usePrRecordsBySetId } from "@/features/prs";
import { deleteWorkout } from "@/features/workout";
import { computeSetTotals } from "@/features/workout/logic/totals";
import { db } from "@/lib/db";
import { listLive, listLiveForKeys } from "@/lib/repo";
import { formatDateMedium, formatDuration } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { PrRecord } from "@/lib/db-types";

/**
 * §7.6 Workout Summary.
 *
 * AD-6: dynamic pages use query params because the build is a static export, so
 * this reads `?id=…` rather than using an `[id]` route segment.
 *
 * "PRs set this session" and the comparison against the previous workout with
 * the same focus are filled in by Phase 4 and Phase 5; the layout slots already
 * exist so nothing needs restructuring later.
 */
function SummaryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const workoutId = searchParams.get("id");
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const prBySetId = usePrRecordsBySetId();

  const data = useLiveQuery(async () => {
    if (!workoutId) return null;
    const workout = await db.workouts.get(workoutId);
    if (!workout) return null;

    // Index seeks (D-18), not table scans: `workout_id` is indexed on links and
    // `workout_exercise_id` on sets.
    const links = (
      await db.workout_exercises
        .where("workout_id")
        .equals(workoutId)
        .and((row) => row.deleted === 0)
        .toArray()
    ).sort((a, b) => a.position - b.position);

    const sets = await listLiveForKeys(
      db.sets,
      "workout_exercise_id",
      links.map((link) => link.id),
    );

    const exercises = await db.exercises.toArray();
    const muscleGroups = await listLive(db.muscle_groups);
    const gym = workout.gym_id ? await db.gyms.get(workout.gym_id) : undefined;

    return { workout, links, sets, exercises, muscleGroups, gym };
  }, [workoutId]);

  if (!workoutId) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6">
        <EmptyState
          title="No workout selected"
          description="Open a workout from your history to see its summary."
          action={<Button onClick={() => router.push("/history/")}>Go to history</Button>}
        />
      </div>
    );
  }

  if (!data) return <Skeleton className="m-4 h-64" />;

  const { workout, links, sets, exercises, muscleGroups, gym } = data;
  const totals = computeSetTotals(sets);

  // PRs earned this session: the records whose creating set belongs to this workout.
  const setIds = new Set(sets.map((set) => set.id));
  const sessionPrs: PrRecord[] = [];
  if (prBySetId) {
    for (const [setId, records] of prBySetId) {
      if (setIds.has(setId)) sessionPrs.push(...records);
    }
  }

  /** Discard a finished workout: delete it and its sets, then go home. */
  const handleDiscard = async () => {
    setDiscarding(true);
    try {
      await deleteWorkout(workout.id);
      await rebuildBoardsForExercises([...new Set(links.map((link) => link.exercise_id))]);
      router.push("/");
    } finally {
      setDiscarding(false);
    }
  };

  /**
   * §10: a set's volume is split **evenly** across the exercise's muscle groups,
   * so the distribution always adds up to 100%.
   */
  const distribution = new Map<string, number>();
  for (const set of sets) {
    if (!set.completed) continue;
    const link = links.find((item) => item.id === set.workout_exercise_id);
    const exercise = exercises.find((item) => item.id === link?.exercise_id);
    const groupIds = exercise?.muscle_group_ids ?? [];
    if (groupIds.length === 0) continue;
    const share = (set.weight * set.reps) / groupIds.length;
    for (const groupId of groupIds) {
      distribution.set(groupId, (distribution.get(groupId) ?? 0) + share);
    }
  }

  const distributionRows = [...distribution.entries()]
    .map(([groupId, volume]) => ({
      name: muscleGroups.find((group) => group.id === groupId)?.name ?? "Unknown",
      volume,
    }))
    .sort((a, b) => b.volume - a.volume);

  const distributionTotal = distributionRows.reduce((sum, row) => sum + row.volume, 0);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <header className="text-center">
        <Trophy aria-hidden className="mx-auto h-12 w-12 text-pr-gold" />
        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight">
          Great work{profile?.username ? `, ${profile.username}` : ""}!
        </h1>
        <p className="mt-1 text-sm text-muted">{workout.title} complete</p>
        <p className="mt-1 text-xs text-muted">
          {formatDateMedium(workout.started_at)}
          {gym ? ` · ${gym.name}` : workout.gym_other ? ` · ${workout.gym_other}` : ""}
        </p>
      </header>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Totals</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <MetricLabel>Duration</MetricLabel>
              <MetricValue className="mt-1">
                {formatDuration(workout.duration_seconds)}
              </MetricValue>
            </div>
            <div>
              <MetricLabel>Volume ({unit})</MetricLabel>
              <MetricValue className="mt-1">{formatWeight(totals.volume, unit)}</MetricValue>
            </div>
            <div>
              <MetricLabel>Sets</MetricLabel>
              <MetricValue className="mt-1">{totals.completedSets}</MetricValue>
            </div>
            <div>
              <MetricLabel>Reps</MetricLabel>
              <MetricValue className="mt-1">{totals.reps}</MetricValue>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card className="mt-3">
        <CardHeader>
          <CardTitle>Muscle distribution</CardTitle>
        </CardHeader>
        <CardContent>
          {distributionRows.length === 0 ? (
            <p className="text-sm text-muted">
              No muscle groups are set on these exercises yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {distributionRows.map((row) => {
                const percent =
                  distributionTotal > 0 ? (row.volume / distributionTotal) * 100 : 0;
                return (
                  <li key={row.name}>
                    <div className="flex items-center justify-between text-xs">
                      <span>{row.name}</span>
                      <span className="tnum font-mono text-muted">
                        {percent.toFixed(1)}%
                      </span>
                    </div>
                    {/* §11: the "ledger bar" segmented distribution. */}
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-raised">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="mt-3">
        <CardHeader>
          <CardTitle>Exercises</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {links.map((link) => {
              const exercise = exercises.find((item) => item.id === link.exercise_id);
              const exerciseSets = sets
                .filter((set) => set.workout_exercise_id === link.id)
                .sort((a, b) => a.position - b.position);
              const labels = exerciseSets
                .filter((set) => set.completed)
                .map((set) => `${formatWeight(set.weight, unit)}×${set.reps}`);

              return (
                <li key={link.id} className="rounded-card border border-hairline p-2">
                  <p className="text-sm font-medium">
                    {exercise?.name ?? "Unknown exercise"}
                    {exercise?.deleted_at ? " (archived)" : ""}
                  </p>
                  <p className="tnum mt-1 font-mono text-xs text-muted">
                    {labels.length > 0 ? labels.join("  ·  ") : "No completed sets"}
                  </p>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {sessionPrs.length > 0 ? (
        <section className="mt-3 rounded-card border border-pr-gold/50 bg-card p-4 shadow-[0_0_24px_var(--accent-glow)]">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-pr-gold">
            <Trophy aria-hidden className="h-5 w-5" />
            {sessionPrs.length} New Personal Record{sessionPrs.length === 1 ? "" : "s"}!
          </h2>
          <ul className="mt-3 space-y-2">
            {sessionPrs.map((record) => {
              const name =
                exercises.find((item) => item.id === record.exercise_id)?.name ?? "Exercise";
              return (
                <li
                  key={record.id}
                  className="flex items-center justify-between gap-2 rounded-card border border-hairline px-3 py-2"
                >
                  <span className="min-w-0 truncate text-sm font-medium">{name}</span>
                  <span className="tnum shrink-0 font-display text-sm font-semibold">
                    {record.weight} × {record.reps}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="mt-3 text-xs text-muted">No personal records this session.</p>
      )}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button className="sm:flex-1" onClick={() => router.push("/")}>
          Done
        </Button>
        <Button variant="outline" className="sm:flex-1" asChild>
          <Link href={`/history/view/?id=${workout.id}`}>Edit this workout</Link>
        </Button>
      </div>

      <div className="mt-3">
        {confirmingDiscard ? (
          <div className="space-y-2 rounded-card border border-danger/40 p-3">
            <p className="text-xs text-danger">
              Discard this workout? It will be deleted from your history.
            </p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                className="flex-1"
                disabled={discarding}
                onClick={() => void handleDiscard()}
              >
                Yes, discard
              </Button>
              <Button
                variant="ghost"
                className="flex-1"
                disabled={discarding}
                onClick={() => setConfirmingDiscard(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="ghost"
            className="w-full text-danger"
            disabled={discarding}
            onClick={() => setConfirmingDiscard(true)}
          >
            Discard workout
          </Button>
        )}
      </div>
    </div>
  );
}

export default function WorkoutSummaryPage() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-64" />}>
      <SummaryContent />
    </Suspense>
  );
}

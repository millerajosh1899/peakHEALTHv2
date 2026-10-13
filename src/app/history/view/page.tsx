"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { WorkoutDetailExercise } from "@/features/history/components/WorkoutDetailExercise";
import { WorkoutEditExercise } from "@/features/history/components/WorkoutEditExercise";
import { WorkoutEditPanel } from "@/features/history/components/WorkoutEditPanel";
import { WorkoutStatsCard } from "@/features/history/components/WorkoutStatsCard";
import { loadWorkoutDetail } from "@/features/history/detail-repo";
import { rebuildBoardsForExercises } from "@/features/prs";
import { useProfile } from "@/features/profile";
import { deleteWorkout } from "@/features/workout";
import { computeSetTotals } from "@/features/workout/logic/totals";
import { db } from "@/lib/db";
import { formatDateMedium, formatTimeOfDay } from "@/lib/dates";

/**
 * §7.7 Workout Overview.
 *
 * AD-6: the build is a static export, so this reads `?id=…` from the query
 * string rather than using an `[id]` route segment.
 */
function WorkoutViewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { show } = useToast();
  const workoutId = searchParams.get("id");
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const detail = useLiveQuery(
    async () => (workoutId ? loadWorkoutDetail(workoutId) : null),
    [workoutId, refreshKey],
  );
  const setTypes = useLiveQuery(
    () => db.set_types.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const gyms = useLiveQuery(
    () => db.gyms.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const splitDays = useLiveQuery(
    () => db.split_days.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const plates = useLiveQuery(
    () => db.plates.filter((row) => row.deleted_at === null).toArray(),
    [],
  );

  if (!workoutId) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <EmptyState
          title="No workout selected"
          description="Open a workout from your history."
          action={<Button onClick={() => router.push("/history/")}>Go to history</Button>}
        />
      </div>
    );
  }

  if (!detail || !setTypes || !muscleGroups || !gyms || !splitDays || !plates) {
    return <Skeleton className="m-4 h-64" />;
  }

  const { workout, exercises, gymName } = detail;
  const allSets = exercises.flatMap((exercise) => exercise.sets);
  const totals = computeSetTotals(allSets);

  const muscleGroupNames = Object.fromEntries(
    muscleGroups.map((group) => [group.id, group.name]),
  );
  const scopeLabels: Record<string, string> = { overall: "Overall" };
  for (const gym of gyms) scopeLabels[gym.id] = gym.name;

  /** §10: a set's volume is split evenly across the exercise's muscle groups. */
  const distribution = new Map<string, number>();
  for (const exercise of exercises) {
    const groupIds = exercise.muscleGroupIds;
    if (groupIds.length === 0) continue;
    for (const set of exercise.sets) {
      if (!set.completed) continue;
      const share = (set.weight * set.reps) / groupIds.length;
      for (const groupId of groupIds) {
        distribution.set(groupId, (distribution.get(groupId) ?? 0) + share);
      }
    }
  }
  const distributionRows = [...distribution.entries()]
    .map(([groupId, volume]) => ({
      name: muscleGroupNames[groupId] ?? "Unknown",
      volume,
    }))
    .sort((a, b) => b.volume - a.volume);

  const handleDelete = async () => {
    setBusy(true);
    try {
      const exerciseIds = exercises.map((exercise) => exercise.exerciseId);
      await deleteWorkout(workout.id);
      // PR-11: deleting a workout rebuilds the boards of every exercise it held.
      await rebuildBoardsForExercises(exerciseIds);
      show({ title: "Workout deleted" });
      router.push("/history/");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-6 pt-6">
      <Link
        href="/history/"
        className="inline-flex items-center gap-1 text-xs font-medium text-accent"
      >
        <ArrowLeft aria-hidden className="h-3 w-3" />
        History
      </Link>

      <header className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight">
            {workout.title}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {formatDateMedium(workout.started_at)} · {formatTimeOfDay(workout.started_at)}
            {gymName ? ` · ${gymName}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing((value) => !value)}>
            <Pencil aria-hidden className="h-4 w-4" />
            {editing ? "Done" : "Edit"}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete workout"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 aria-hidden className="h-4 w-4 text-danger" />
          </Button>
        </div>
      </header>

      {editing && (
        <div className="mt-4">
          <WorkoutEditPanel
            workout={workout}
            gyms={gyms.map((gym) => ({ id: gym.id, label: gym.name }))}
            splitDays={splitDays.map((day) => ({ id: day.id, label: day.name }))}
          />
        </div>
      )}

      <div className="mt-5">
        <WorkoutStatsCard
          totals={totals}
          durationSeconds={workout.duration_seconds}
          unit={unit}
          distribution={distributionRows}
        />
      </div>

      {workout.notes.trim() && (
        <Card className="mt-3">
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm">{workout.notes}</p>
          </CardContent>
        </Card>
      )}

      <div className="mt-3 space-y-3">
        {exercises.length === 0 ? (
          <EmptyState
            title="No exercises"
            description="This workout has no exercises recorded."
          />
        ) : editing ? (
          exercises.map((exercise) => (
            <WorkoutEditExercise
              key={exercise.linkId}
              exercise={exercise}
              workoutId={workout.id}
              gymId={workout.gym_id}
              setTypes={setTypes}
              unit={unit}
              plateWeights={[...new Set(plates.map((plate) => plate.weight))].sort(
                (a, b) => b - a,
              )}
              scopeLabels={scopeLabels}
              onChanged={() => setRefreshKey((value) => value + 1)}
            />
          ))
        ) : (
          exercises.map((exercise) => (
            <WorkoutDetailExercise
              key={exercise.linkId}
              exercise={exercise}
              setTypes={setTypes}
              unit={unit}
              scopeLabels={scopeLabels}
            />
          ))
        )}
      </div>

      {confirmDelete && (
        <div
          role="alertdialog"
          aria-label="Delete workout"
          className="mt-4 rounded-card border border-danger p-3"
        >
          <p className="text-sm font-medium">Delete this workout?</p>
          <p className="mt-1 text-sm text-muted">
            Its {allSets.length} set{allSets.length === 1 ? "" : "s"} will be removed and PR
            boards will be rebuilt. This cannot be undone.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleDelete()}>
              Delete
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WorkoutViewPage() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-64" />}>
      <WorkoutViewContent />
    </Suspense>
  );
}

"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ExercisePicker } from "@/features/exercises/components/ExercisePicker";
import { emptyPlateConfig, PlateCalculatorSheet } from "@/features/plates";
import {
  PrSummary,
  prAlertText,
  rebuildBoardsForExercise,
  rebuildBoardsForExercises,
  recordsForSet,
  usePrRecordsBySetId,
} from "@/features/prs";
import { useProfile } from "@/features/profile";
import { db } from "@/lib/db";
import type { PlateConfig, SplitDay, WorkoutSet } from "@/lib/db-types";
import { compareAlphabetical } from "@/lib/sort";
import { ExerciseCard } from "@/features/workout/components/ExerciseCard";
import { LiveWorkoutHeader } from "@/features/workout/components/LiveWorkoutHeader";
import { PauseSheet } from "@/features/workout/components/PauseSheet";
import { defaultSetTypeId, resolvePrefill } from "@/features/workout/logic/prefill";
import { computeSetTotals } from "@/features/workout/logic/totals";
import {
  addExerciseToWorkout,
  addSet,
  deleteSet,
  finishWorkout,
  listSetsForWorkout,
  listWorkoutExercises,
  loadPrefillCandidates,
  pauseWorkout,
  removeWorkoutExercise,
  resumeWorkout,
  setSetCompleted,
  updateSet,
  useActiveWorkout,
} from "@/features/workout";

/** Fallback step and bar when nothing is configured. */
const DEFAULT_BAR = 45;

export default function LiveWorkoutPage() {
  const router = useRouter();
  const { show } = useToast();
  const profile = useProfile();
  const workout = useActiveWorkout();

  const [openCards, setOpenCards] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [plateSetId, setPlateSetId] = useState<string | null>(null);

  const links = useLiveQuery(async () => {
    if (!workout) return [];
    return listWorkoutExercises(workout.id);
  }, [workout?.id]);
  const sets = useLiveQuery(async () => {
    if (!workout) return [] as WorkoutSet[];
    return listSetsForWorkout(workout.id);
  }, [workout?.id]);
  const exercises = useLiveQuery(
    () => db.exercises.toArray(),
    [],
  );
  const setTypes = useLiveQuery(
    () => db.set_types.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const plates = useLiveQuery(
    () => db.plates.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const gyms = useLiveQuery(
    () => db.gyms.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  // §7.5: the picker's muscle-group default is the selected split day's groups.
  const splitDay = useLiveQuery<SplitDay | undefined>(async () => {
    if (!workout?.split_day_id) return undefined;
    return db.split_days.get(workout.split_day_id);
  }, [workout?.split_day_id]);

  const unit = profile?.weight_unit ?? "lbs";

  // PR-12: labels live in `pr_records`, keyed by the set that created them.
  const prBySetId = usePrRecordsBySetId();

  const scopeLabels = useMemo(() => {
    const labels: Record<string, string> = { overall: "Overall" };
    for (const gym of gyms ?? []) labels[gym.id] = gym.name;
    return labels;
  }, [gyms]);

  const plateWeights = useMemo(
    () => (plates ?? []).map((plate) => plate.weight).sort((a, b) => b - a),
    [plates],
  );

  const setsByLink = useMemo(() => {
    const map = new Map<string, WorkoutSet[]>();
    for (const set of sets ?? []) {
      const list = map.get(set.workout_exercise_id) ?? [];
      list.push(set);
      map.set(set.workout_exercise_id, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
  }, [sets]);

  const totals = useMemo(() => computeSetTotals(sets ?? []), [sets]);

  if (!workout) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <EmptyState
          title="No workout in progress"
          description="Start a workout to begin logging sets."
          action={
            <Button onClick={() => router.push("/workout/start/")}>Start workout</Button>
          }
        />
      </div>
    );
  }

  if (!links || !sets || !exercises || !setTypes || !muscleGroups || !gyms) {
    return <Skeleton className="m-4 h-64" />;
  }

  const sortedSetTypes = [...setTypes].sort((a, b) => a.sort_order - b.sort_order);
  const workingSetType =
    sortedSetTypes.find((type) => type.counts_for_prs) ?? sortedSetTypes[0];

  const gymLabel =
    gyms.find((gym) => gym.id === workout.gym_id)?.name ??
    workout.gym_other ??
    "No gym";

  const headerMuscleIds = new Set<string>();
  for (const link of links) {
    const exercise = exercises.find((item) => item.id === link.exercise_id);
    for (const id of exercise?.muscle_group_ids ?? []) headerMuscleIds.add(id);
  }
  const headerMuscles = muscleGroups
    .filter((group) => headerMuscleIds.has(group.id))
    .sort((a, b) => compareAlphabetical(a.name, b.name));

  const plateConfigFor = (set: WorkoutSet): PlateConfig => {
    if (set.plate_config) return set.plate_config;
    const exercise = exercises.find(
      (item) =>
        item.id ===
        links.find((link) => link.id === set.workout_exercise_id)?.exercise_id,
    );
    return emptyPlateConfig(
      exercise?.bar_weight || DEFAULT_BAR,
      exercise?.plate_mode ?? "per_side",
    ) as PlateConfig;
  };

  const handleAddExercises = async (exerciseIds: string[]) => {
    for (const exerciseId of exerciseIds) {
      await addExerciseToWorkout(workout.id, exerciseId);
    }
  };

  /**
   * §7.3 Add Set: copies the previous set's type and plate config, and prefills
   * the weight using AD-11.
   */
  const handleAddSet = async (workoutExerciseId: string, exerciseId: string) => {
    const existing = setsByLink.get(workoutExerciseId) ?? [];
    const previous = existing.at(-1);

    const setTypeId = defaultSetTypeId(
      previous ? { setTypeId: previous.set_type_id } : undefined,
      workingSetType.id,
    );

    const candidates = await loadPrefillCandidates(exerciseId, {
      excludeWorkoutId: workout.id,
    });
    const prefill = resolvePrefill({
      candidates,
      setTypeId,
      currentGymId: workout.gym_id,
      previousSetInExercise: previous
        ? {
            weight: previous.weight,
            reps: previous.reps,
            plateConfig: previous.plate_config,
          }
        : undefined,
    });

    await addSet({
      workoutExerciseId,
      setTypeId,
      weight: prefill.weight === "" ? 0 : prefill.weight,
      reps: prefill.reps === "" ? 0 : prefill.reps,
      plateConfig: prefill.plateConfig,
    });
  };

  const handlePause = async () => {
    await pauseWorkout(workout.id);
    setPauseOpen(true);
  };

  const handleContinue = async () => {
    await resumeWorkout(workout.id);
    setPauseOpen(false);
  };

  const handleFinish = async () => {
    await finishWorkout(workout.id);
    // PR-11: finishing a workout rebuilds the boards of every exercise it touched,
    // because the workout is only now "completed" (AD-11 ranks completed workouts).
    await rebuildBoardsForExercises(links.map((link) => link.exercise_id));
    setPauseOpen(false);
    router.push(`/workout/summary/?id=${workout.id}`);
  };

  const plateSet = plateSetId
    ? (sets ?? []).find((set) => set.id === plateSetId)
    : undefined;

  /**
   * §7.3 + PR-11 + PR-14: marking a set complete rebuilds that exercise's boards
   * and raises a live alert when the set set a PR.
   *
   * Unchecking also rebuilds, so the badge and the boards always reflect current
   * truth — a removed PR re-activates the record it replaced.
   */
  const handleToggleComplete = async (
    setId: string,
    completed: boolean,
    exerciseId: string,
  ) => {
    await setSetCompleted(setId, completed);

    const records = await rebuildBoardsForExercise(exerciseId);
    if (!completed) return;

    const created = recordsForSet(records, setId);
    if (created.length === 0) return;

    show({
      title: "New PR",
      description: prAlertText(created, scopeLabels),
      tone: "pr",
    });
  };

  return (
    <div className="pb-32">
      <LiveWorkoutHeader
        workout={workout}
        gymLabel={gymLabel}
        totals={totals}
        muscleGroups={headerMuscles}
        unit={unit}
        onPause={() => void handlePause()}
        onFinish={() => void handleFinish()}
      />

      <div className="mx-auto w-full max-w-3xl space-y-3 px-4 py-4">
        {links.length === 0 ? (
          <EmptyState
            title="No exercises yet"
            description="Add the first exercise to start logging sets."
            action={
              <Button onClick={() => setPickerOpen(true)}>
                <Plus aria-hidden className="h-4 w-4" />
                Add exercise
              </Button>
            }
          />
        ) : (
          links.map((link) => {
            const exercise = exercises.find((item) => item.id === link.exercise_id);
            if (!exercise) return null;
            return (
              <ExerciseCard
                key={link.id}
                link={link}
                exercise={exercise}
                sets={setsByLink.get(link.id) ?? []}
                setTypes={sortedSetTypes}
                muscleGroups={muscleGroups}
                unit={unit}
                plateWeights={plateWeights}
                open={openCards[link.id] ?? false}
                onOpenChange={(open) =>
                  setOpenCards((current) => ({ ...current, [link.id]: open }))
                }
                onAddSet={() => void handleAddSet(link.id, exercise.id)}
                onUpdateSet={(setId, patch) => void updateSet(setId, patch)}
                onToggleComplete={(setId, completed) => {
                  void handleToggleComplete(setId, completed, exercise.id);
                }}
                onDeleteSet={(setId) => void deleteSet(setId)}
                onRemove={() => void removeWorkoutExercise(link.id)}
                onOpenPlateCalculator={(setId) => setPlateSetId(setId)}
                plateConfigFor={plateConfigFor}
                prBySetId={prBySetId}
                scopeLabels={scopeLabels}
                prSummary={
                  <PrSummary
                    records={(prBySetId ? [...prBySetId.values()].flat() : []).filter(
                      (record) => record.exercise_id === exercise.id,
                    )}
                    // §7.3: the summary is for THIS gym; Overall when there is none.
                    scope={workout.gym_id}
                    scopeLabel={
                      workout.gym_id
                        ? (scopeLabels[workout.gym_id] ?? "this gym")
                        : "Overall"
                    }
                  />
                }
              />
            );
          })
        )}

        {links.length > 0 && (
          <Button variant="outline" className="w-full" onClick={() => setPickerOpen(true)}>
            <Plus aria-hidden className="h-4 w-4" />
            Add exercise
          </Button>
        )}
      </div>

      <ExercisePicker
        // Remount per open so the default filters re-seed (§7.5).
        key={pickerOpen ? "open" : "closed"}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        defaultMuscleGroupIds={splitDay?.muscle_group_ids ?? []}
        defaultEquipmentIds={null}
        onAdd={handleAddExercises}
      />

      {plateSet && (
        <PlateCalculatorSheet
          open={Boolean(plateSetId)}
          onOpenChange={(open) => {
            if (!open) setPlateSetId(null);
          }}
          value={plateConfigFor(plateSet)}
          plateWeights={plateWeights}
          unit={unit}
          onChange={(next: PlateConfig) => {
            // The stored weight follows the plates, so the two never disagree.
            void updateSet(plateSet.id, {
              plate_config: next,
              weight: plateTotal(next),
            });
          }}
        />
      )}

      <PauseSheet
        open={pauseOpen}
        onOpenChange={setPauseOpen}
        onContinue={handleContinue}
        onFinish={handleFinish}
      />
    </div>
  );
}

/** Local total so the page does not reach into the plate module's internals. */
function plateTotal(config: PlateConfig): number {
  const perSide = Object.entries(config.plates).reduce(
    (sum, [weight, count]) => sum + Number(weight) * count,
    0,
  );
  return (
    Math.round((config.bar + perSide * (config.mode === "per_side" ? 2 : 1)) * 1000) / 1000
  );
}

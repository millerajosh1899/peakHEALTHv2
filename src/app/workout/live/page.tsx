"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleHeader,
} from "@/components/ui/Collapsible";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ExercisePicker } from "@/features/exercises/components/ExercisePicker";
import { ExerciseHistorySheet } from "@/features/history/components/ExerciseHistorySheet";
import { emptyPlateConfig, PlateCalculatorSheet } from "@/features/plates";
import {
  prAlertText,
  rebuildBoardsForExercise,
  rebuildBoardsForExercises,
  recordsForSet,
  usePrRecordsBySetId,
} from "@/features/prs";
import { useProfile } from "@/features/profile";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import type {
  PlateConfig,
  PrRecord,
  SplitDay,
  WorkoutExercise,
  WorkoutSet,
} from "@/lib/db-types";
import { compareAlphabetical } from "@/lib/sort";
import { ExerciseCard } from "@/features/workout/components/ExerciseCard";
import { LiveWorkoutHeader } from "@/features/workout/components/LiveWorkoutHeader";
import { PauseSheet } from "@/features/workout/components/PauseSheet";
import { SupersetSheet } from "@/features/workout/components/SupersetSheet";
import { markPlanCompleted } from "@/features/planner/completePlan";
import { defaultSetTypeId, pickFirstSetOfExercise, resolvePrefill } from "@/features/workout/logic/prefill";
import { computeSetTotals } from "@/features/workout/logic/totals";
import {
  addExerciseToWorkout,
  addSet,
  completeSuperset,
  createSuperset,
  deleteSet,
  deleteWorkout,
  finishWorkout,
  listSetsForWorkout,
  listWorkoutExercises,
  loadPrefillCandidates,
  moveSupersetMember,
  pauseWorkout,
  removeWorkoutExercise,
  resumeWorkout,
  setSetCompleted,
  updateSet,
  updateWorkout,
  updateWorkoutExerciseNotes,
  useActiveWorkout,
  warmupSetTypeId,
} from "@/features/workout";

/** Fallback step and bar when nothing is configured. */
const DEFAULT_BAR = 45;

export default function LiveWorkoutPage() {
  const router = useRouter();
  const { show } = useToast();
  const profile = useProfile();
  const workout = useActiveWorkout();

  const [openCards, setOpenCards] = useState<Record<string, boolean>>({});
  // A superset block starts open and can be collapsed to one header row.
  const [openSupersets, setOpenSupersets] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [plateSetId, setPlateSetId] = useState<string | null>(null);
  const [historyExerciseId, setHistoryExerciseId] = useState<string | null>(null);
  const [supersetOpen, setSupersetOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [firstSetPlateConfigs, setFirstSetPlateConfigs] = useState<Map<string, PlateConfig | null>>(
    new Map(),
  );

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
    () => listLive(db.set_types),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => listLive(db.muscle_groups),
    [],
  );
  const plates = useLiveQuery(
    () => listLive(db.plates),
    [],
  );
  const gyms = useLiveQuery(
    () => listLive(db.gyms),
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

  // Preload each exercise's first-set plate config from its most recent
  // completed workout at this gym, so the plate calculator pre-populates with
  // the warm-up / first set rather than starting empty.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!workout) return;
      const exerciseIds = [...new Set((links ?? []).map((link) => link.exercise_id))];
      if (exerciseIds.length === 0) return;
      const results = await Promise.all(
        exerciseIds.map(async (exerciseId) => {
          const candidates = await loadPrefillCandidates(exerciseId, {
            excludeWorkoutId: workout.id,
          });
          const picked = pickFirstSetOfExercise({
            candidates,
            currentGymId: workout.gym_id ?? null,
          });
          return [exerciseId, picked?.plateConfig ?? null] as [
            string,
            PlateConfig | null,
          ];
        }),
      );
      if (!cancelled) setFirstSetPlateConfigs(new Map(results));
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [workout, links]);

  // §7.3: superset members grouped by their shared id, ordered by position.
  const supersetGroups = useMemo(() => {
    const groups = new Map<string, WorkoutExercise[]>();
    for (const link of links ?? []) {
      if (link.superset_id === null) continue;
      const list = groups.get(link.superset_id) ?? [];
      list.push(link);
      groups.set(link.superset_id, list);
    }
    for (const list of groups.values()) list.sort((a, b) => a.position - b.position);
    return groups;
  }, [links]);

  // §7.3: the workout is rendered as blocks — a standalone exercise or one superset.
  const blocks = useMemo(() => {
    const result: Array<{ id: string; links: WorkoutExercise[] }> = [];
    for (const link of links ?? []) {
      const last = result[result.length - 1];
      if (
        last &&
        last.links[0].superset_id !== null &&
        last.links[0].superset_id === link.superset_id
      ) {
        last.links.push(link);
      } else {
        result.push({ id: link.superset_id ?? link.id, links: [link] });
      }
    }
    return result;
  }, [links]);

  if (!workout) {
    if (leaving) return <Skeleton className="m-4 h-64" />;
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8">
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

  if (
    !links ||
    !sets ||
    !exercises ||
    !setTypes ||
    !muscleGroups ||
    !gyms
  ) {
    return <Skeleton className="m-4 h-64" />;
  }

  const sortedSetTypes = [...setTypes].sort((a, b) => a.sort_order - b.sort_order);
  // §7.3: an exercise's first set is a warm-up.
  const firstSetTypeId = warmupSetTypeId(setTypes);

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
    const historyConfig = firstSetPlateConfigs.get(exercise?.id ?? "");
    if (historyConfig) return historyConfig;
    return emptyPlateConfig(
      exercise?.bar_weight || DEFAULT_BAR,
      exercise?.plate_mode ?? "per_side",
    ) as PlateConfig;
  };

  /**
   * §7.3 Add Set: copies the previous set's type and plate config, and prefills
   * the weight using AD-11. The first set of an exercise is a warm-up.
   */
  const addSetForExercise = async (workoutExerciseId: string, exerciseId: string) => {
    const existing = setsByLink.get(workoutExerciseId) ?? [];
    const previous = existing.at(-1);

    const setTypeId = defaultSetTypeId(
      previous ? { setTypeId: previous.set_type_id } : undefined,
      firstSetTypeId,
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

  /**
   * AD-11 weight prefill, applied after the card is already visible. Only fills
   * a pristine first set (0 × 0) so it never clobbers a value the user typed
   * while the query was in flight.
   */
  const prefillFirstSet = async (exerciseId: string, setId: string) => {
    const candidates = await loadPrefillCandidates(exerciseId, {
      excludeWorkoutId: workout.id,
    });
    const prefill = resolvePrefill({
      candidates,
      setTypeId: firstSetTypeId,
      currentGymId: workout.gym_id,
    });
    if (prefill.weight === "" && prefill.reps === "") return;

    const current = await db.sets.get(setId);
    if (!current || current.weight !== 0 || current.reps !== 0 || current.completed) return;

    await updateSet(setId, {
      weight: prefill.weight === "" ? 0 : prefill.weight,
      reps: prefill.reps === "" ? 0 : prefill.reps,
      plate_config: prefill.plateConfig,
    });
  };

  /**
   * §7.3: a newly added exercise arrives ready to log — its first set is created
   * straight away (a warm-up) and its card opens expanded. The picker closes
   * immediately; the weight prefill lands a beat later so it never blocks the tap.
   */
  const handleAddExercise = async (exerciseId: string) => {
    const link = await addExerciseToWorkout(workout.id, exerciseId);
    const firstSet = await addSet({
      workoutExerciseId: link.id,
      setTypeId: firstSetTypeId,
      weight: 0,
      reps: 0,
    });
    setOpenCards((current) => ({ ...current, [link.id]: true }));
    void prefillFirstSet(link.exercise_id, firstSet.id);
  };

  /** §7.3: create a superset with its setup weight and reps, and open it. */
  const handleCreateSuperset = async (
    exerciseIds: string[],
    rounds: number,
    weightLbs: number,
    reps: number,
  ) => {
    const created = await createSuperset({
      workoutId: workout.id,
      exerciseIds,
      rounds,
      weight: weightLbs,
      reps,
    });
    const first = created[0];
    if (first) setOpenCards((current) => ({ ...current, [first.id]: true }));
  };

  const handleMoveMember = async (linkId: string, direction: -1 | 1) => {
    await moveSupersetMember(linkId, direction);
  };

  /**
   * §7.3: complete every remaining set in a superset, then rebuild its PRs.
   *
   * The sets left open before the tap are remembered, so a PR they create can be
   * announced once, the same way a single set is announced.
   */
  const handleCompleteSuperset = async (supersetId: string) => {
    const pendingSetIds = (supersetGroups.get(supersetId) ?? []).flatMap((link) =>
      (setsByLink.get(link.id) ?? [])
        .filter((set) => !set.completed)
        .map((set) => set.id),
    );

    const exerciseIds = await completeSuperset(supersetId);

    const created: PrRecord[] = [];
    for (const id of exerciseIds) {
      const records = await rebuildBoardsForExercise(id);
      for (const setId of pendingSetIds) created.push(...recordsForSet(records, setId));
    }

    show(
      created.length > 0
        ? { title: "New PR", description: prAlertText(created, scopeLabels), tone: "pr" }
        : { title: "Superset complete" },
    );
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
    setLeaving(true);
    setPauseOpen(false);
    const id = workout.id;
    const planId = workout.plan_id ?? null;
    const exerciseIds = links.map((link) => link.exercise_id);
    await finishWorkout(id);
    // P5.1: the plan's workout is done, so the server can close the plan. The
    // call is fire-and-forget and must not delay the summary.
    if (planId) void markPlanCompleted(planId);
    // Navigate immediately; PR-11 rebuilds the boards in the background.
    router.push(`/workout/summary/?id=${id}`);
    await rebuildBoardsForExercises(exerciseIds);
  };

  /** Discard: delete the workout and its sets without saving, then go home. */
  const handleDiscard = async () => {
    await deleteWorkout(workout.id);
    await rebuildBoardsForExercises([...new Set(links.map((link) => link.exercise_id))]);
    setPauseOpen(false);
    router.push("/");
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
    linkId: string,
  ) => {
    await setSetCompleted(setId, completed);

    const records = await rebuildBoardsForExercise(exerciseId);
    if (!completed) return;

    // §7.3: completing a set advances to the next superset exercise that still has
    // work, wrapping from the last back to the first. When nothing is left, the
    // superset completes itself.
    const link = links.find((item) => item.id === linkId);
    if (link?.superset_id) {
      const group = supersetGroups.get(link.superset_id);
      if (group) {
        const index = group.findIndex((item) => item.id === linkId);
        const hasIncomplete = (member: WorkoutExercise) =>
          (setsByLink.get(member.id) ?? []).some(
            (set) => set.id !== setId && !set.completed,
          );

        let next: WorkoutExercise | undefined;
        for (let offset = 1; offset <= group.length; offset++) {
          const candidate = group[(index + offset) % group.length];
          if (hasIncomplete(candidate)) {
            next = candidate;
            break;
          }
        }

        if (next) {
          // Open the block too, so a collapsed superset cannot hide the next set.
          setOpenSupersets((current) => ({ ...current, [link.superset_id as string]: true }));
          setOpenCards((current) => ({ ...current, [linkId]: false, [next.id]: true }));
          document
            .getElementById(`exercise-card-${next.id}`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          await handleCompleteSuperset(link.superset_id);
        }
      }
    }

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
        onSaveNotes={(notes) => void updateWorkout(workout.id, { notes })}
      />

      <div className="mx-auto w-full max-w-[1440px] space-y-2 px-4 py-4 md:px-8">
        {links.length === 0 ? (
          <EmptyState
            title="No exercises yet"
            description="Add an exercise, or group a few into a superset"
            action={
              <div className="flex w-full flex-col gap-2 sm:flex-row">
                <Button className="flex-1" onClick={() => setPickerOpen(true)}>
                  <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                  Add exercise
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setSupersetOpen(true)}
                >
                  New superset
                </Button>
              </div>
            }
          />
        ) : (
          blocks.map((block) => {
            const renderCard = (
              link: WorkoutExercise,
              superset?: { index: number; total: number },
            ) => {
              const exercise = exercises.find((item) => item.id === link.exercise_id);
              if (!exercise) return null;
              return (
                <div key={link.id} id={`exercise-card-${link.id}`}>
                  <ExerciseCard
                    link={link}
                    exercise={exercise}
                    sets={setsByLink.get(link.id) ?? []}
                    setTypes={sortedSetTypes}
                    muscleGroups={muscleGroups}
                    unit={unit}
                    open={openCards[link.id] ?? false}
                    onOpenChange={(open) =>
                      setOpenCards((current) => ({ ...current, [link.id]: open }))
                    }
                    onAddSet={() => void addSetForExercise(link.id, exercise.id)}
                    onUpdateSet={(setId, patch) => void updateSet(setId, patch)}
                    onToggleComplete={(setId, completed) => {
                      void handleToggleComplete(setId, completed, exercise.id, link.id);
                    }}
                    onDeleteSet={(setId) => void deleteSet(setId)}
                    onRemove={() => void removeWorkoutExercise(link.id)}
                    onOpenPlateCalculator={(setId) => setPlateSetId(setId)}
                    plateConfigFor={plateConfigFor}
                    prBySetId={prBySetId}
                    scopeLabels={scopeLabels}
                    onOpenHistory={() => setHistoryExerciseId(exercise.id)}
                    onUpdateNotes={(notes) => void updateWorkoutExerciseNotes(link.id, notes)}
                    superset={
                      superset
                        ? {
                            index: superset.index,
                            total: superset.total,
                            onMoveUp: () => void handleMoveMember(link.id, -1),
                            onMoveDown: () => void handleMoveMember(link.id, 1),
                          }
                        : undefined
                    }
                  />
                </div>
              );
            };

            if (block.links.length === 1) return renderCard(block.links[0]);

            // The whole block turns green once every set in it is complete.
            const blockSets = block.links.flatMap((link) => setsByLink.get(link.id) ?? []);
            const completedSets = blockSets.filter((set) => set.completed).length;
            const blockComplete =
              blockSets.length > 0 && completedSets === blockSets.length;
            const memberNames = block.links.map(
              (link) =>
                exercises.find((item) => item.id === link.exercise_id)?.name ?? "Exercise",
            );

            // A superset collapses to one header row, the same height as a
            // collapsed exercise card, with the member names and a Superset chip.
            return (
              <Collapsible
                key={block.id}
                open={openSupersets[block.id] ?? true}
                onOpenChange={(open) =>
                  setOpenSupersets((current) => ({ ...current, [block.id]: open }))
                }
                className={
                  blockComplete
                    ? "card-edge rounded-card border border-success/50 bg-card"
                    : "card-edge rounded-card border border-hairline bg-card"
                }
              >
                <CollapsibleHeader
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={blockComplete}
                      className={blockComplete ? "border-success text-success" : undefined}
                      onClick={() => void handleCompleteSuperset(block.id)}
                    >
                      <Check aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                      Complete superset
                    </Button>
                  }
                  trailing={
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="tnum font-mono text-xs text-muted">
                        {completedSets}/{blockSets.length} sets
                      </span>
                      {blockComplete && (
                        <span
                          aria-label="Superset complete"
                          className="inline-flex items-center gap-1 rounded-tag border border-hairline bg-raised px-2 py-0.5 text-xs font-medium text-success"
                        >
                          <Check aria-hidden className="h-3 w-3" strokeWidth={1.5} />
                          Complete
                        </span>
                      )}
                    </span>
                  }
                >
                  <span className="block truncate">{memberNames.join(" + ")}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    <Chip>Superset</Chip>
                  </span>
                </CollapsibleHeader>

                <CollapsibleContent className="space-y-2 border-t border-hairline p-2">
                  {block.links.map((link, index) =>
                    renderCard(link, { index, total: block.links.length }),
                  )}
                </CollapsibleContent>
              </Collapsible>
            );
          })
        )}

        {links.length > 0 && (
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setPickerOpen(true)}>
              <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              Add exercise
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => setSupersetOpen(true)}>
              New superset
            </Button>
          </div>
        )}
      </div>

      <ExercisePicker
        // Remount per open so the default filters re-seed (§7.5).
        key={pickerOpen ? "exercise-picker-open" : "exercise-picker-closed"}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        defaultMuscleGroupIds={splitDay?.muscle_group_ids ?? []}
        onAdd={handleAddExercise}
      />

      <SupersetSheet
        // Remount per open so the filters and selection re-seed (§7.5).
        key={supersetOpen ? "superset-open" : "superset-closed"}
        open={supersetOpen}
        onOpenChange={setSupersetOpen}
        defaultMuscleGroupIds={splitDay?.muscle_group_ids ?? []}
        onCreate={handleCreateSuperset}
      />

      <ExerciseHistorySheet
        open={historyExerciseId !== null}
        onOpenChange={(open) => {
          if (!open) setHistoryExerciseId(null);
        }}
        exerciseId={historyExerciseId ?? ""}
        exerciseName={
          exercises.find((item) => item.id === historyExerciseId)?.name ?? "Exercise"
        }
        setTypes={sortedSetTypes}
        unit={unit}
        // §7.3: the summary is for THIS gym; Overall when there is none.
        scope={workout.gym_id}
        scopeLabel={
          workout.gym_id ? (scopeLabels[workout.gym_id] ?? "this gym") : "Overall"
        }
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
        onDiscard={handleDiscard}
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

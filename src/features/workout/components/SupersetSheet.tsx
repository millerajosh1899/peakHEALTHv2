"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Input } from "@/components/ui/Input";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { cn } from "@/lib/cn";
import { ExerciseFilterControls } from "@/features/exercises/components/ExerciseFilterControls";
import { useExerciseFilters } from "@/features/exercises/use-exercise-filters";
import { useProfile } from "@/features/profile";
import { fromDisplayWeight } from "@/lib/units";

/**
 * §7.3 New superset: pick two or more exercises, the number of rounds, and the
 * weight and reps for those rounds. Every exercise in the superset then gets that
 * many sets, typed "Super Set" — a superset deliberately gets no warm-up set.
 *
 * The weight and reps fill every set at setup. Each set can still be edited on
 * its own afterwards.
 */
export function SupersetSheet({
  open,
  onOpenChange,
  defaultMuscleGroupIds,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMuscleGroupIds: string[];
  onCreate: (
    exerciseIds: string[],
    rounds: number,
    /** Already converted to stored lbs. */
    weightLbs: number,
    reps: number,
  ) => Promise<unknown>;
}) {
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";
  const exercises = useLiveQuery(
    () => listLive(db.exercises),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => listLive(db.muscle_groups),
    [],
  );
  const equipment = useLiveQuery(
    () => listLive(db.equipment),
    [],
  );

  const filters = useExerciseFilters(defaultMuscleGroupIds);
  const [selected, setSelected] = useState<string[]>([]);
  const [rounds, setRounds] = useState("3");
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!exercises || !muscleGroups || !equipment) return null;

  const visible = filters.apply(exercises);
  const muscleGroupOptions = muscleGroups.map((group) => ({ id: group.id, label: group.name }));
  const equipmentOptions = equipment.map((item) => ({ id: item.id, label: item.name }));
  const roundsNumber = Number.parseInt(rounds, 10);

  const toggle = (exerciseId: string) =>
    setSelected((current) =>
      current.includes(exerciseId)
        ? current.filter((value) => value !== exerciseId)
        : [...current, exerciseId],
    );

  const submit = async () => {
    if (selected.length < 2) {
      setError("Pick at least two exercises for the superset");
      return;
    }
    if (!Number.isInteger(roundsNumber) || roundsNumber < 1) {
      setError("Rounds must be a whole number of at least 1");
      return;
    }
    const weightNumber = weight.trim() === "" ? 0 : Number.parseFloat(weight);
    if (!Number.isFinite(weightNumber) || weightNumber < 0) {
      setError("Weight must be a number of 0 or more");
      return;
    }
    const repsNumber = reps.trim() === "" ? 0 : Number.parseFloat(reps);
    if (!Number.isInteger(repsNumber) || repsNumber < 0) {
      setError("Reps must be a whole number of 0 or more");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Stored weights are lbs, so a kg entry is converted once here.
      const weightLbs = Math.round(fromDisplayWeight(weightNumber, unit) * 100) / 100;
      await onCreate(selected, roundsNumber, weightLbs, repsNumber);
      onOpenChange(false);
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Could not create the superset",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="New superset"
        description="Group two or more exercises and log them back to back."
      >
        <div className="space-y-4">
          <ExerciseFilterControls
            typeFilter={filters.typeFilter}
            onTypeChange={filters.setTypeFilter}
            muscleFilter={filters.muscleFilter}
            onMuscleChange={filters.setMuscleFilter}
            equipmentFilter={filters.equipmentFilter}
            onEquipmentChange={filters.setEquipmentFilter}
            query={filters.query}
            onQueryChange={filters.setQuery}
            muscleGroupOptions={muscleGroupOptions}
            equipmentOptions={equipmentOptions}
            focusMuscleGroupIds={defaultMuscleGroupIds}
          />

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">
              {visible.length} exercise{visible.length === 1 ? "" : "s"}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={filters.reset}>
              Reset filters
            </Button>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              title="No matching exercises"
              description="Adjust the filters, or add exercises in Settings → Exercise Library."
            />
          ) : (
            <ul className="divide-y divide-hairline rounded-card border border-hairline">
              {visible.map((exercise) => {
                const isSelected = selected.includes(exercise.id);
                return (
                  <li key={exercise.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggle(exercise.id)}
                      className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-[120ms] ease-out-soft ${
                        isSelected ? "bg-raised" : "hover:bg-raised"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                          isSelected ? "border-accent bg-accent" : "border-hairline",
                        )}
                      >
                        {isSelected && (
                          <Check className="h-3 w-3" style={{ color: "var(--accent-fg)" }} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {exercise.name}
                      </span>
                      <Chip>{exercise.type === "cardio" ? "Cardio" : "Weight"}</Chip>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <Field label="Rounds" htmlFor="superset-rounds">
            <Input
              id="superset-rounds"
              selectOnFocus
              type="text"
              inputMode="numeric"
              value={rounds}
              onChange={(event) => setRounds(event.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Weight (${unit})`} htmlFor="superset-weight">
              <Input
                id="superset-weight"
                selectOnFocus
                type="text"
                inputMode="decimal"
                value={weight}
                placeholder="0"
                onChange={(event) => setWeight(event.target.value)}
              />
            </Field>
            <Field label="Reps" htmlFor="superset-reps">
              <Input
                id="superset-reps"
                selectOnFocus
                type="text"
                inputMode="numeric"
                value={reps}
                placeholder="0"
                onChange={(event) => setReps(event.target.value)}
              />
            </Field>
          </div>
          <p className="text-xs text-muted">
            Each exercise gets {Number.isInteger(roundsNumber) ? roundsNumber : 0} sets, typed
            as a Super Set. They all start at {weight.trim() === "" ? "0" : weight}{" "}
            {unit} and {reps.trim() === "" ? "0" : reps} reps. Edit a set after the
            superset is made if one round differs.
          </p>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <Button
            type="button"
            className="w-full"
            disabled={busy || selected.length < 2}
            onClick={() => void submit()}
          >
            Create superset
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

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
import { cn } from "@/lib/cn";
import { ExerciseFilterControls } from "@/features/exercises/components/ExerciseFilterControls";
import { useExerciseFilters } from "@/features/exercises/use-exercise-filters";

/**
 * §7.3 New superset: pick two or more exercises and the number of rounds. Every
 * exercise in the superset then gets that many sets, typed "Super Set" — a superset
 * deliberately gets no warm-up set.
 */
export function SupersetSheet({
  open,
  onOpenChange,
  defaultMuscleGroupIds,
  defaultEquipmentIds,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMuscleGroupIds: string[];
  defaultEquipmentIds: string[] | null;
  onCreate: (exerciseIds: string[], rounds: number) => Promise<unknown>;
}) {
  const exercises = useLiveQuery(
    () => db.exercises.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const equipment = useLiveQuery(
    () => db.equipment.filter((row) => row.deleted_at === null).toArray(),
    [],
  );

  const filters = useExerciseFilters(defaultMuscleGroupIds, defaultEquipmentIds);
  const [selected, setSelected] = useState<string[]>([]);
  const [rounds, setRounds] = useState("3");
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
    setBusy(true);
    setError(null);
    try {
      await onCreate(selected, roundsNumber);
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
            defaultMuscleGroupIds={defaultMuscleGroupIds}
            defaultEquipmentIds={defaultEquipmentIds}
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
                      className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left ${
                        isSelected ? "bg-accent-soft" : "hover:bg-raised"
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
          <p className="text-xs text-muted">
            Each exercise gets {Number.isInteger(roundsNumber) ? roundsNumber : 0} sets, typed
            as a Super Set.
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

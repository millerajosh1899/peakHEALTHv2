"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { db } from "@/lib/db";
import { ExerciseFilterControls } from "./ExerciseFilterControls";
import { useExerciseFilters } from "../use-exercise-filters";

/**
 * §7.5 Exercise Picker.
 *
 * Type, muscle group and equipment are searchable dropdowns, plus a free-text
 * search box. The list is pre-filtered per open: muscle group = the selected
 * split day's muscle groups (no filter for a custom focus); equipment = what the
 * selected gym has (an empty `gym_ids` means all gyms; no equipment filter at all
 * for Other/none, signalled by `defaultEquipmentIds === null`).
 *
 * Tapping an exercise adds it straight away and closes the sheet — one tap, one
 * exercise. Filters reset per open (the caller remounts this on open), so the
 * §7.5 defaults are back every time.
 */
export function ExercisePicker({
  open,
  onOpenChange,
  defaultMuscleGroupIds,
  defaultEquipmentIds,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMuscleGroupIds: string[];
  defaultEquipmentIds: string[] | null;
  onAdd: (exerciseId: string) => Promise<unknown>;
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
  const [busy, setBusy] = useState(false);

  /** Add one exercise, then close; the caller expands the new card (§7.3). */
  const add = async (exerciseId: string) => {
    setBusy(true);
    try {
      await onAdd(exerciseId);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  if (!exercises || !muscleGroups || !equipment) return null;

  const visible = filters.apply(exercises);
  const muscleGroupOptions = muscleGroups.map((group) => ({ id: group.id, label: group.name }));
  const equipmentOptions = equipment.map((item) => ({ id: item.id, label: item.name }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Add exercises"
        description="Tap an exercise to add it to the workout."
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
              {visible.map((exercise) => (
                <li key={exercise.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void add(exercise.id)}
                    className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-raised disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {exercise.name}
                    </span>
                    <Chip>{exercise.type === "cardio" ? "Cardio" : "Weight"}</Chip>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
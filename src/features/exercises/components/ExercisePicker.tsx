"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { ExerciseFilterControls } from "./ExerciseFilterControls";
import { useExerciseFilters } from "../use-exercise-filters";

/**
 * §7.5 Exercise Picker.
 *
 * Type, muscle group and equipment are single-select searchable dropdowns, plus a
 * free-text search box. The muscle-group options are pre-filtered to the selected
 * split day's muscle groups (all muscle groups for a custom focus).
 *
 * Tapping an exercise adds it straight away and closes the sheet — one tap, one
 * exercise. Filters reset per open (the caller remounts this on open), so the
 * §7.5 defaults are back every time.
 */
export function ExercisePicker({
  open,
  onOpenChange,
  defaultMuscleGroupIds,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMuscleGroupIds: string[];
  onAdd: (exerciseId: string) => Promise<unknown>;
}) {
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

  const filters = useExerciseFilters();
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
  // Muscle-group options are pre-filtered to the focus (split-day) muscle groups;
  // fall back to all muscle groups when there is no focus.
  const muscleGroupOptions = (
    defaultMuscleGroupIds.length > 0
      ? muscleGroups.filter((group) => defaultMuscleGroupIds.includes(group.id))
      : muscleGroups
  ).map((group) => ({ id: group.id, label: group.name }));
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
                    className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-raised disabled:opacity-50"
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
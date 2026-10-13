"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterChipGroup } from "@/components/ui/FilterChipGroup";
import { Input } from "@/components/ui/Input";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { db } from "@/lib/db";
import type { ExerciseType } from "@/lib/db-types";
import { compareAlphabetical } from "@/lib/sort";

type TypeFilter = "all" | ExerciseType;

/**
 * §7.5 Exercise Picker.
 *
 * Filters: type, muscle group (multi), equipment (multi), plus a search box.
 *
 * Defaults per open: muscle group = the selected split day's muscle groups (no
 * filter for a custom focus); equipment = what the selected gym has (an empty
 * `gym_ids` means all gyms; no equipment filter at all for Other/none, signalled
 * by `defaultEquipmentIds === null`).
 *
 * "Every time an exercise is added, all filters reset to these defaults", so
 * `resetFilters` runs after every successful add.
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
  onAdd: (exerciseIds: string[]) => Promise<unknown>;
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

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [muscleFilter, setMuscleFilter] = useState<string[]>(defaultMuscleGroupIds);
  const [equipmentFilter, setEquipmentFilter] = useState<string[]>(defaultEquipmentIds ?? []);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const resetFilters = () => {
    setTypeFilter("all");
    setMuscleFilter(defaultMuscleGroupIds);
    setEquipmentFilter(defaultEquipmentIds ?? []);
    setQuery("");
    setSelected([]);
  };

  if (!exercises || !muscleGroups || !equipment) return null;

  const visible = exercises
    .filter((exercise) => typeFilter === "all" || exercise.type === typeFilter)
    .filter(
      (exercise) =>
        muscleFilter.length === 0 ||
        exercise.muscle_group_ids.some((id) => muscleFilter.includes(id)),
    )
    .filter((exercise) => {
      // No gym selected (or an "Other" gym) means no equipment filter (§7.5).
      if (defaultEquipmentIds === null || equipmentFilter.length === 0) return true;
      return (
        exercise.equipment_id !== null && equipmentFilter.includes(exercise.equipment_id)
      );
    })
    .filter((exercise) =>
      query.trim()
        ? exercise.name.toLowerCase().includes(query.trim().toLowerCase())
        : true,
    )
    .sort((a, b) => compareAlphabetical(a.name, b.name));

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Add exercises"
        description="Tap to select one or more, then add them to the workout."
      >
        <div className="space-y-4">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <Input
              type="search"
              value={query}
              aria-label="Search exercises"
              placeholder="Search exercises…"
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
            />
          </div>

          <FilterChipGroup
            label="Type"
            options={[
              { id: "all", label: "All" },
              { id: "weight", label: "Weight" },
              { id: "cardio", label: "Cardio" },
            ]}
            selected={[typeFilter]}
            onToggle={(id) => setTypeFilter(id as TypeFilter)}
          />

          <FilterChipGroup
            label="Muscle group"
            options={muscleGroups.map((group) => ({ id: group.id, label: group.name }))}
            selected={muscleFilter}
            onToggle={(id) =>
              setMuscleFilter((current) =>
                current.includes(id)
                  ? current.filter((value) => value !== id)
                  : [...current, id],
              )
            }
          />

          {defaultEquipmentIds !== null && (
            <FilterChipGroup
              label="Equipment"
              options={equipment.map((item) => ({ id: item.id, label: item.name }))}
              selected={equipmentFilter}
              onToggle={(id) =>
                setEquipmentFilter((current) =>
                  current.includes(id)
                    ? current.filter((value) => value !== id)
                    : [...current, id],
                )
              }
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">
              {visible.length} exercise{visible.length === 1 ? "" : "s"}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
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

          <Button
            type="button"
            className="w-full"
            disabled={busy || selected.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                await onAdd(selected);
                // §7.5: reset every filter to the defaults after each add.
                resetFilters();
                onOpenChange(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Plus aria-hidden className="h-4 w-4" />
            Add {selected.length > 0 ? `${selected.length} ` : ""}exercise
            {selected.length === 1 ? "" : "s"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
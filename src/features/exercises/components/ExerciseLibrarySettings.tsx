"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import type { Exercise } from "@/lib/db-types";
import { compareAlphabetical } from "@/lib/sort";
import { countWorkoutsPerExercise, createExercise, listExercises, updateExercise } from "../repo";
import { ExerciseDeleteDialog } from "./ExerciseDeleteDialog";
import { ExerciseForm } from "./ExerciseForm";
import { ExerciseRow } from "./ExerciseRow";

/**
 * §7.9 Exercise Library: a searchable, alphabetical list with create, edit and
 * delete. Delete is soft, so history keeps resolving.
 */
export function ExerciseLibrarySettings() {
  const { show } = useToast();
  const exercises = useLiveQuery(() => listExercises(), []);
  const equipment = useLiveQuery(
    () => listLive(db.equipment),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => listLive(db.muscle_groups),
    [],
  );
  const usage = useLiveQuery(() => countWorkoutsPerExercise(), []);

  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Exercise | undefined>(undefined);
  const [pendingDelete, setPendingDelete] = useState<Exercise | null>(null);

  if (!exercises || !equipment || !muscleGroups) {
    return <Skeleton className="h-40 w-full" />;
  }

  const equipmentOptions = equipment
    .map((item) => ({ id: item.id, label: item.name }))
    .sort((a, b) => compareAlphabetical(a.label, b.label));
  const muscleGroupOptions = muscleGroups
    .map((group) => ({ id: group.id, label: group.name }))
    .sort((a, b) => compareAlphabetical(a.label, b.label));

  const needle = query.trim().toLowerCase();
  const visible = needle
    ? exercises.filter((exercise) => exercise.name.toLowerCase().includes(needle))
    : exercises;

  return (
    <div className="space-y-4">
                <div className="flex items-end gap-2 sm:max-w-[520px]">
        <div className="min-w-0 flex-1">
          <label
            className="mb-1 block text-xs font-medium text-muted"
            htmlFor="exercise-search"
          >
            Search exercises
          </label>
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <Input
              id="exercise-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name"
              className="pl-9"
            />
          </div>
        </div>
        <Button
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
        >
          <Plus aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          New exercise
        </Button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={needle ? "No matches" : "No exercises yet"}
          description={
            needle
              ? "Try a different search"
              : "Add the movements you train. They power logging, PRs and analytics."
          }
        />
      ) : (
        <ul className="divide-y divide-hairline rounded-card border border-hairline">
          {visible.map((exercise) => (
            <ExerciseRow
              key={exercise.id}
              exercise={exercise}
              equipmentLabel={
                equipment.find((item) => item.id === exercise.equipment_id)?.name ?? null
              }
              muscleLabels={exercise.muscle_group_ids
                .map((id) => muscleGroups.find((group) => group.id === id)?.name)
                .filter((label): label is string => Boolean(label))}
              onEdit={() => {
                setEditing(exercise);
                setFormOpen(true);
              }}
              onDelete={() => setPendingDelete(exercise)}
            />
          ))}
        </ul>
      )}

      <ExerciseDeleteDialog
        exercise={pendingDelete}
        workoutCount={pendingDelete ? (usage?.[pendingDelete.id] ?? 0) : 0}
        onClose={() => setPendingDelete(null)}
      />

      <ExerciseForm
        // Remount per exercise so the form state is always freshly seeded.
        key={editing?.id ?? "new"}
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={editing}
        equipmentOptions={equipmentOptions}
        muscleGroupOptions={muscleGroupOptions}
        onSubmit={async (input) => {
          if (editing) {
            await updateExercise(editing.id, input);
            show({ title: `${input.name} updated` });
          } else {
            await createExercise(input);
            show({ title: `${input.name} created` });
          }
        }}
      />
    </div>
  );
}

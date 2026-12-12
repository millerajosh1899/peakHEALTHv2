"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { Exercise } from "@/lib/db-types";
import { deleteExercise } from "../repo";

/**
 * §7.9: "If the exercise has history, warn 'Used in N workouts — history is
 * kept' and keep it resolvable in history (shown with an '(archived)' suffix)."
 *
 * The exercise is soft-deleted, so past workouts still resolve it; the suffix is
 * applied by `displayExerciseName`.
 */
export function ExerciseDeleteDialog({
  exercise,
  workoutCount,
  onClose,
}: {
  exercise: Exercise | null;
  workoutCount: number;
  onClose: () => void;
}) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);

  if (!exercise) return null;

  return (
    <div
      role="alertdialog"
      aria-label="Delete exercise"
      className="rounded-card border border-danger p-4"
    >
      <p className="text-sm font-medium">Delete &ldquo;{exercise.name}&rdquo;?</p>
      <p className="mt-1 text-sm text-muted">
        {workoutCount === 0
          ? "It will be removed from your library."
          : `Used in ${workoutCount} workout${workoutCount === 1 ? "" : "s"} — history is kept, and the exercise is shown as "(archived)".`}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await deleteExercise(exercise.id);
              show({ title: `${exercise.name} archived` });
              onClose();
            } catch (error) {
              show({
                title: "Could not delete exercise",
                description: error instanceof Error ? error.message : "Unknown error",
                tone: "error",
              });
            } finally {
              setBusy(false);
            }
          }}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import type { Exercise } from "@/lib/db-types";

/** One row in the Exercise Library list (§7.9). */
export function ExerciseRow({
  exercise,
  equipmentLabel,
  muscleLabels,
  onEdit,
  onDelete,
}: {
  exercise: Exercise;
  equipmentLabel: string | null;
  muscleLabels: string[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex items-start gap-2 p-2">
      <div className="min-w-0 flex-1 px-1 py-1">
        <p className="truncate text-sm font-medium">{exercise.name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <Chip>{exercise.type === "cardio" ? "Cardio" : "Weight"}</Chip>
          {equipmentLabel && <Chip>{equipmentLabel}</Chip>}
          {muscleLabels.map((label) => (
            <Chip key={label} tone="accent">
              {label}
            </Chip>
          ))}
          {exercise.plate_calc_enabled && <Chip>Plate calc</Chip>}
        </div>
      </div>
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Edit ${exercise.name}`}
        onClick={onEdit}
      >
        <Pencil aria-hidden className="h-4 w-4" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={`Delete ${exercise.name}`}
        onClick={onDelete}
      >
        <Trash2 aria-hidden className="h-4 w-4 text-danger" />
      </Button>
    </li>
  );
}

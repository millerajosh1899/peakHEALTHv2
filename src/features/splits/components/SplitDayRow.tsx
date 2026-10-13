"use client";

import { GripVertical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/MultiSelect";

export interface DraftDay {
  /** Stable key for React; not persisted. */
  key: string;
  /** Present when the day already exists, so its id (and history) survives. */
  id?: string;
  name: string;
  muscle_group_ids: string[];
}

/** One day inside the split editor: name, muscle groups, reorder, remove. */
export function SplitDayRow({
  day,
  index,
  total,
  muscleGroupOptions,
  onNameChange,
  onMusclesChange,
  onMoveUp,
  onMoveDown,
  onRemove,
  onDragStart,
  onDrop,
}: {
  day: DraftDay;
  index: number;
  total: number;
  muscleGroupOptions: MultiSelectOption[];
  onNameChange: (value: string) => void;
  onMusclesChange: (next: string[]) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  return (
    <li
      draggable
      onDragStart={onDragStart}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
      className="space-y-2 rounded-card border border-hairline p-2"
    >
      <div className="flex items-center gap-2">
        <GripVertical aria-hidden className="h-4 w-4 shrink-0 text-muted" />
        <Input
          value={day.name}
          aria-label={`Day ${index + 1} name`}
          placeholder={`Day ${index + 1}`}
          onChange={(event) => onNameChange(event.target.value)}
        />
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Move day ${index + 1} up`}
          disabled={index === 0}
          onClick={onMoveUp}
        >
          <span aria-hidden>&uarr;</span>
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Move day ${index + 1} down`}
          disabled={index === total - 1}
          onClick={onMoveDown}
        >
          <span aria-hidden>&darr;</span>
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Remove day ${index + 1}`}
          disabled={total === 1}
          onClick={onRemove}
        >
          <Trash2 aria-hidden className="h-4 w-4 text-danger" />
        </Button>
      </div>

      <MultiSelect
        id={`day-muscles-${day.key}`}
        options={muscleGroupOptions}
        selected={day.muscle_group_ids}
        onChange={onMusclesChange}
        placeholder="No muscle groups"
        emptyLabel="Add muscle groups in Settings first"
      />
    </li>
  );
}

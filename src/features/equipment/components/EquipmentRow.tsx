"use client";

import { Check, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MultiSelect, type MultiSelectOption } from "@/components/ui/MultiSelect";
import type { Equipment } from "@/lib/db-types";

/** One equipment row: rename plus gym availability (§7.9). */
export function EquipmentRow({
  item,
  gymOptions,
  editing,
  editingName,
  busy,
  onEditingNameChange,
  onStartEdit,
  onCancelEdit,
  onSaveName,
  onDelete,
  onGymIdsChange,
}: {
  item: Equipment;
  gymOptions: MultiSelectOption[];
  editing: boolean;
  editingName: string;
  busy: boolean;
  onEditingNameChange: (value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveName: () => void;
  onDelete: () => void;
  onGymIdsChange: (next: string[]) => void;
}) {
  return (
    <li className="space-y-3 p-4">
      <div className="flex items-center gap-2">
        {editing ? (
          <>
            <Input
              value={editingName}
              onChange={(event) => onEditingNameChange(event.target.value)}
              aria-label={`Rename ${item.name}`}
            />
            <Button
              size="icon"
              variant="ghost"
              aria-label="Save name"
              disabled={busy}
              onClick={onSaveName}
            >
              <Check aria-hidden className="h-4 w-4 text-success" strokeWidth={1.5} />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Cancel rename" onClick={onCancelEdit}>
              <X aria-hidden className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate px-1 text-sm font-medium">
              {item.name}
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Rename ${item.name}`}
              onClick={onStartEdit}
            >
              <Pencil aria-hidden className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Delete ${item.name}`}
              onClick={onDelete}
            >
              <Trash2 aria-hidden className="h-4 w-4 text-danger" />
            </Button>
          </>
        )}
      </div>

      <div>
        <span className="mb-1.5 block text-xs text-muted">
          Available at{" "}
          {item.gym_ids.length === 0
            ? "all gyms"
            : `${item.gym_ids.length} gym${item.gym_ids.length === 1 ? "" : "s"}`}
        </span>
        <MultiSelect
          id={`equipment-gyms-${item.id}`}
          options={gymOptions}
          selected={item.gym_ids}
          onChange={onGymIdsChange}
          placeholder="All gyms"
          emptyLabel="Add a gym first"
        />
      </div>
    </li>
  );
}

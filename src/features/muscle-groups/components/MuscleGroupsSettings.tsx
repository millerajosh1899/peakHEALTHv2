"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { NameListEditor } from "@/components/ui/NameListEditor";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  countUsageByMuscleGroup,
  createMuscleGroup,
  deleteMuscleGroup,
  listMuscleGroups,
  renameMuscleGroup,
} from "../repo";

/**
 * §7.9 Muscle Groups.
 *
 * Deleting warns with the number of exercises and split days that use it, then
 * removes it from their arrays (see `deleteMuscleGroup`).
 */
export function MuscleGroupsSettings() {
  const groups = useLiveQuery(() => listMuscleGroups(), []);
  const usage = useLiveQuery(() => countUsageByMuscleGroup(), []);

  if (!groups) return <Skeleton className="h-32 w-full" />;

  return (
    <NameListEditor
      items={groups}
      label="Muscle group"
      placeholder="e.g. Traps"
      emptyTitle="No muscle groups yet"
      emptyDescription="Muscle groups drive the distribution bars and the split days."
      onCreate={createMuscleGroup}
      onRename={renameMuscleGroup}
      onDelete={(group) => deleteMuscleGroup(group.id)}
      deleteTitle="Delete this muscle group?"
      deleteWarning={(group) => {
        const counts = usage?.[group.id] ?? { exercises: 0, splitDays: 0 };
        if (counts.exercises === 0 && counts.splitDays === 0) {
          return `"${group.name}" will be removed.`;
        }
        return `Used by ${counts.exercises} exercise${counts.exercises === 1 ? "" : "s"} and ${counts.splitDays} split day${counts.splitDays === 1 ? "" : "s"}. It will be removed from them.`;
      }}
    />
  );
}

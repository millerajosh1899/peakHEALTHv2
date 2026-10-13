"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { NameListEditor } from "@/components/ui/NameListEditor";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  countWorkoutsPerGym,
  createGym,
  deleteGym,
  listGyms,
  renameGym,
} from "../repo";

/**
 * §7.9 Gym Locations.
 *
 * Deleting a gym keeps the workouts and their history but clears `gym_id`, so
 * the confirmation states how many workouts that affects.
 */
export function GymLocationsSettings() {
  const gyms = useLiveQuery(() => listGyms(), []);
  const counts = useLiveQuery(() => countWorkoutsPerGym(), []);

  if (!gyms) return <Skeleton className="h-32 w-full" />;

  return (
    <NameListEditor
      items={gyms}
      label="Gym name"
      placeholder="e.g. Riverside Fitness"
      emptyTitle="No gyms yet"
      emptyDescription="Add the places you train so PRs can be tracked per gym."
      onCreate={createGym}
      onRename={renameGym}
      onDelete={(gym) => deleteGym(gym.id)}
      deleteTitle="Delete this gym?"
      deleteWarning={(gym) => {
        const count = counts?.[gym.id] ?? 0;
        if (count === 0) return `"${gym.name}" will be removed.`;
        return `Used in ${count} workout${count === 1 ? "" : "s"} — the history is kept, but those workouts will lose their location.`;
      }}
    />
  );
}

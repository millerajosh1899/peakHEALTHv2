"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import type { Split, SplitDay } from "@/lib/db-types";
import { compareAlphabetical } from "@/lib/sort";
import {
  activateSplit,
  createSplit,
  deleteSplit,
  listSplits,
  updateSplit,
  type SplitDayInput,
} from "../repo";
import { SplitEditor } from "./SplitEditor";
import { SplitRow } from "./SplitRow";

/**
 * §7.9 Workout Splits: list, create, edit, delete and activate.
 *
 * Activating one deactivates the others in a single transaction (see
 * `activateSplit`) — the same rule Supabase enforces with a partial unique
 * index, so the repo and the database agree.
 */
export function SplitsSettings() {
  const { show } = useToast();
  const splits = useLiveQuery(() => listSplits(), []);
  const days = useLiveQuery(
    () => db.split_days.filter((row) => row.deleted_at === null).toArray(),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => db.muscle_groups.filter((row) => row.deleted_at === null).toArray(),
    [],
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Split | undefined>(undefined);
  const [editingDays, setEditingDays] = useState<SplitDay[]>([]);
  const [pendingDelete, setPendingDelete] = useState<Split | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (error: unknown) =>
    show({
      title: "Something went wrong",
      description: error instanceof Error ? error.message : "Unknown error",
      tone: "error",
    });

  if (!splits || !days || !muscleGroups) return <Skeleton className="h-40 w-full" />;

  const muscleGroupOptions = muscleGroups
    .map((group) => ({ id: group.id, label: group.name }))
    .sort((a, b) => compareAlphabetical(a.label, b.label));

  const daysFor = (splitId: string) =>
    days.filter((day) => day.split_id === splitId).sort((a, b) => a.position - b.position);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          onClick={() => {
            setEditing(undefined);
            setEditingDays([]);
            setFormOpen(true);
          }}
        >
          <Plus aria-hidden className="h-4 w-4" />
          New split
        </Button>
      </div>

      {splits.length === 0 ? (
        <EmptyState
          title="No splits yet"
          description="Create a split so the dashboard can suggest your next workout."
        />
      ) : (
        <ul className="divide-y divide-hairline rounded-card border border-hairline">
          {splits.map((split) => (
            <SplitRow
              key={split.id}
              split={split}
              days={daysFor(split.id)}
              busy={busy}
              onActivate={async () => {
                setBusy(true);
                try {
                  await activateSplit(split.id);
                  show({ title: `${split.name} is now active` });
                } catch (error) {
                  fail(error);
                } finally {
                  setBusy(false);
                }
              }}
              onEdit={() => {
                setEditing(split);
                setEditingDays(daysFor(split.id));
                setFormOpen(true);
              }}
              onDelete={() => setPendingDelete(split)}
            />
          ))}
        </ul>
      )}

      {pendingDelete && (
        <div
          role="alertdialog"
          aria-label="Delete split"
          className="rounded-card border border-danger p-3"
        >
          <p className="text-sm font-medium">Delete &ldquo;{pendingDelete.name}&rdquo;?</p>
          <p className="mt-1 text-sm text-muted">
            The split and its days are removed. Past workouts keep their history.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await deleteSplit(pendingDelete.id);
                  show({ title: `${pendingDelete.name} deleted` });
                  setPendingDelete(null);
                } catch (error) {
                  fail(error);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      )}

      <SplitEditor
        key={editing?.id ?? "new"}
        open={formOpen}
        onOpenChange={setFormOpen}
        split={editing}
        initialDays={editingDays}
        muscleGroupOptions={muscleGroupOptions}
        onSave={async (name: string, dayInputs: SplitDayInput[]) => {
          if (editing) {
            await updateSplit(editing.id, name, dayInputs);
            show({ title: `${name} updated` });
          } else {
            await createSplit(name, dayInputs);
            show({ title: `${name} created` });
          }
        }}
      />
    </div>
  );
}

"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { compareAlphabetical } from "@/lib/sort";
import {
  createEquipment,
  deleteEquipment,
  listEquipment,
  renameEquipment,
  updateEquipment,
} from "../repo";
import { EquipmentRow } from "./EquipmentRow";

/**
 * §7.9 Equipment: name plus gym availability.
 *
 * The default is "All gyms" (an empty `gym_ids`), which the user can narrow to
 * specific gyms. The Exercise Picker reads this to decide what to offer (§7.5).
 */
export function EquipmentSettings() {
  const { show } = useToast();
  const equipment = useLiveQuery(() => listEquipment(), []);
  const gyms = useLiveQuery(
    () => db.gyms.filter((row) => row.deleted_at === null).toArray(),
    [],
  );

  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [busy, setBusy] = useState(false);

  const fail = (error: unknown) =>
    show({
      title: "Something went wrong",
      description: error instanceof Error ? error.message : "Unknown error",
      tone: "error",
    });

  if (!equipment || !gyms) return <Skeleton className="h-40 w-full" />;

  const gymOptions = gyms
    .map((gym) => ({ id: gym.id, label: gym.name }))
    .sort((a, b) => compareAlphabetical(a.label, b.label));

  return (
    <div className="space-y-4">
      <form
        className="flex items-end gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!newName.trim()) return;
          setBusy(true);
          try {
            await createEquipment(newName);
            show({ title: `${newName.trim()} added` });
            setNewName("");
          } catch (error) {
            fail(error);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="min-w-0 flex-1">
          <label className="mb-1 block text-xs font-medium text-muted" htmlFor="equipment-name">
            Equipment
          </label>
          <Input
            id="equipment-name"
            value={newName}
            placeholder="e.g. Trap Bar"
            onChange={(event) => setNewName(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy || !newName.trim()}>
          <Plus aria-hidden className="h-4 w-4" />
          Add
        </Button>
      </form>

      {equipment.length === 0 ? (
        <EmptyState
          title="No equipment yet"
          description="Equipment controls which exercises the picker offers at each gym."
        />
      ) : (
        <ul className="divide-y divide-hairline rounded-card border border-hairline">
          {equipment.map((item) => (
            <EquipmentRow
              key={item.id}
              item={item}
              gymOptions={gymOptions}
              editing={editingId === item.id}
              editingName={editingName}
              busy={busy}
              onEditingNameChange={setEditingName}
              onStartEdit={() => {
                setEditingId(item.id);
                setEditingName(item.name);
              }}
              onCancelEdit={() => setEditingId(null)}
              onSaveName={async () => {
                setBusy(true);
                try {
                  await renameEquipment(item.id, editingName);
                  setEditingId(null);
                } catch (error) {
                  fail(error);
                } finally {
                  setBusy(false);
                }
              }}
              onDelete={async () => {
                try {
                  await deleteEquipment(item.id);
                  show({ title: `${item.name} deleted` });
                } catch (error) {
                  fail(error);
                }
              }}
              onGymIdsChange={(next) => {
                void updateEquipment(item.id, { gym_ids: next }).catch(fail);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

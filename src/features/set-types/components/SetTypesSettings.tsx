"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import {
  countSetsPerSetType,
  createSetType,
  listSetTypes,
  reorderSetTypes,
  setCountsForPrs,
} from "../repo";
import type { SetType } from "@/lib/db-types";
import { DeleteSetTypeDialog } from "./DeleteSetTypeDialog";

/**
 * §7.9 Rep Types (set types).
 *
 * `counts_for_prs` is what makes a set eligible for a PR (AD-11). Reordering
 * uses up/down buttons rather than drag only, so it is keyboard accessible
 * (§7.9 requires both).
 */
export function SetTypesSettings() {
  const { show } = useToast();
  const types = useLiveQuery(() => listSetTypes(), []);
  const usage = useLiveQuery(() => countSetsPerSetType(), []);
  const [newName, setNewName] = useState("");
  const [newCountsForPrs, setNewCountsForPrs] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<SetType | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (error: unknown) =>
    show({
      title: "Something went wrong",
      description: error instanceof Error ? error.message : "Unknown error",
      tone: "error",
    });

  const move = async (index: number, direction: -1 | 1) => {
    if (!types) return;
    const target = index + direction;
    if (target < 0 || target >= types.length) return;
    const next = [...types];
    [next[index], next[target]] = [next[target], next[index]];
    try {
      await reorderSetTypes(next);
    } catch (error) {
      fail(error);
    }
  };

  if (!types) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="space-y-4">
      <form
        className="flex items-end gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!newName.trim()) return;
          setBusy(true);
          try {
            await createSetType(newName, newCountsForPrs);
            show({ title: `${newName.trim()} added` });
            setNewName("");
            setNewCountsForPrs(true);
          } catch (error) {
            fail(error);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="min-w-0 flex-1">
          <label
            className="mb-1 block text-xs font-medium text-muted"
            htmlFor="rep-type-name"
          >
            Rep type
          </label>
          <Input
            id="rep-type-name"
            value={newName}
            placeholder="Back-off set"
            onChange={(event) => setNewName(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy || !newName.trim()}>
          <Plus aria-hidden className="h-4 w-4" />
          Add
        </Button>
      </form>

      {types.length === 0 ? (
        <EmptyState title="No rep types" description="A set needs a rep type before it can count" />
      ) : (
        <ul className="divide-y divide-hairline rounded-card border border-hairline">
          {types.map((type, index) => (
            <li key={type.id} className="flex items-center gap-1 p-2">
              <span className="min-w-0 flex-1 truncate px-1 text-sm">{type.name}</span>
              <span className="flex items-center gap-2 text-xs text-muted">
                <span id={`pr-${type.id}`} className="hidden sm:inline">
                  Counts for PRs
                </span>
                <Switch
                  checked={type.counts_for_prs}
                  aria-labelledby={`pr-${type.id}`}
                  aria-label={`${type.name} counts for PRs`}
                  onCheckedChange={(checked) => {
                    void setCountsForPrs(type.id, checked).catch(fail);
                  }}
                />
              </span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Move ${type.name} up`}
                disabled={index === 0}
                onClick={() => void move(index, -1)}
              >
                <ArrowUp aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Move ${type.name} down`}
                disabled={index === types.length - 1}
                onClick={() => void move(index, 1)}
              >
                <ArrowDown aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete ${type.name}`}
                onClick={() => setPendingDelete(type)}
              >
                <Trash2 aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <DeleteSetTypeDialog
        setType={pendingDelete}
        allTypes={types}
        usage={usage ?? {}}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}

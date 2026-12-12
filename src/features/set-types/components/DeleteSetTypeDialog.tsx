"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { deleteSetType } from "../repo";
import type { SetType } from "@/lib/db-types";

/**
 * §7.9: deleting a rep type that is in use asks for a replacement type, and the
 * sets are reassigned in the same transaction. The last remaining type cannot be
 * deleted at all (enforced again in the repo, which is the real guard).
 */
export function DeleteSetTypeDialog({
  setType,
  allTypes,
  usage,
  onClose,
}: {
  setType: SetType | null;
  allTypes: SetType[];
  usage: Record<string, number>;
  onClose: () => void;
}) {
  const { show } = useToast();
  const [replacementId, setReplacementId] = useState("");
  const [busy, setBusy] = useState(false);

  if (!setType) return null;

  const inUse = usage[setType.id] ?? 0;
  const isLastType = allTypes.length <= 1;
  const others = allTypes.filter((type) => type.id !== setType.id);
  const blocked = isLastType || (inUse > 0 && !replacementId);

  return (
    <div
      role="alertdialog"
      aria-label="Delete rep type"
      className="space-y-3 rounded-card border border-danger/50 bg-card p-4"
    >
      <p className="text-sm font-medium">Delete &ldquo;{setType.name}&rdquo;?</p>

      {isLastType ? (
        <p className="text-sm text-muted">
          You can&rsquo;t delete the last remaining rep type
        </p>
      ) : inUse > 0 ? (
        <>
          <p className="text-sm text-muted">
            Used by {inUse} set{inUse === 1 ? "" : "s"}. Choose the rep type that should
            replace it
          </p>
          <label className="block text-xs font-medium text-muted" htmlFor="replacement">
            Replacement rep type
          </label>
          <select
            id="replacement"
            value={replacementId}
            onChange={(event) => setReplacementId(event.target.value)}
            className="min-h-12 w-full rounded-control border border-hairline bg-card px-3 text-sm text-fg"
          >
            <option value="">Choose…</option>
            {others.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </>
      ) : (
        <p className="text-sm text-muted">
          &ldquo;{setType.name}&rdquo; will be removed
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="danger"
          disabled={busy || blocked}
          onClick={async () => {
            setBusy(true);
            try {
              const reassigned = await deleteSetType(setType.id, replacementId || undefined);
              show({
                title: `${setType.name} deleted`,
                description:
                  reassigned > 0
                    ? `${reassigned} set${reassigned === 1 ? "" : "s"} reassigned`
                    : undefined,
              });
              onClose();
            } catch (error) {
              show({
                title: "Could not delete rep type",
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

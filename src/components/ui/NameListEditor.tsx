"use client";

import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export interface NameListItem {
  id: string;
  name: string;
}

/**
 * Add / rename / delete list for the name-only library entities
 * (Gym Locations, Muscle Groups).
 *
 * Kept generic so those two sections do not duplicate form, editing and error
 * handling. Entities with extra fields (plates, rep types, equipment,
 * exercises) render their own rows instead.
 */
export function NameListEditor<T extends NameListItem>({
  items,
  label,
  placeholder,
  emptyTitle,
  emptyDescription,
  onCreate,
  onRename,
  onDelete,
  deleteWarning,
  deleteTitle,
}: {
  items: T[];
  label: string;
  placeholder: string;
  emptyTitle: string;
  emptyDescription: string;
  onCreate: (name: string) => Promise<unknown>;
  onRename: (id: string, name: string) => Promise<unknown>;
  onDelete: (item: T) => Promise<unknown>;
  /** Extra warning content shown in the delete confirmation. */
  deleteWarning?: (item: T) => string | undefined;
  deleteTitle: string;
}) {
  const { show } = useToast();
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>, successTitle?: string) => {
    setBusy(true);
    try {
      await action();
      if (successTitle) show({ title: successTitle });
      return true;
    } catch (error) {
      show({
        title: "Something went wrong",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        className="flex items-end gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!newName.trim()) return;
          const ok = await run(() => onCreate(newName), `${newName.trim()} added`);
          if (ok) setNewName("");
        }}
      >
        <div className="min-w-0 flex-1">
          <label
            className="mb-1 block text-xs font-medium text-muted"
            htmlFor="name-list-new"
          >
            {label}
          </label>
          <Input
            id="name-list-new"
            value={newName}
            placeholder={placeholder}
            onChange={(event) => setNewName(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy || !newName.trim()}>
          <Plus aria-hidden className="h-4 w-4" />
          Add
        </Button>
      </form>
      {items.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <ul className="divide-y divide-hairline rounded-card border border-hairline">
          {items.map((item) => (
            <NameRow
              key={item.id}
              item={item}
              busy={busy}
              editing={editingId === item.id}
              editingName={editingName}
              onEditingNameChange={setEditingName}
              onStartEdit={() => {
                setEditingId(item.id);
                setEditingName(item.name);
              }}
              onCancelEdit={() => setEditingId(null)}
              onSaveEdit={async () => {
                const ok = await run(() => onRename(item.id, editingName), "Renamed");
                if (ok) setEditingId(null);
              }}
              onRequestDelete={() => setPendingDelete(item)}
            />
          ))}
        </ul>
      )}
      {pendingDelete && (
        <DeleteConfirm
          item={pendingDelete}
          busy={busy}
          title={deleteTitle}
          warning={deleteWarning?.(pendingDelete)}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            const target = pendingDelete;
            const ok = await run(() => onDelete(target), `${target.name} deleted`);
            if (ok) setPendingDelete(null);
          }}
        />
      )}
    </div>
  );
}

/** A single row: either the display state or the inline rename form. */
function NameRow<T extends NameListItem>({
  item,
  busy,
  editing,
  editingName,
  onEditingNameChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onRequestDelete,
}: {
  item: T;
  busy: boolean;
  editing: boolean;
  editingName: string;
  onEditingNameChange: (value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onRequestDelete: () => void;
}) {
  if (editing) {
    return (
      <li className="flex items-center gap-2 p-2 pl-3">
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
          onClick={onSaveEdit}
        >
          <Check aria-hidden className="h-4 w-4 text-success" strokeWidth={1.5} />
        </Button>
        <Button size="icon" variant="ghost" aria-label="Cancel rename" onClick={onCancelEdit}>
          <X aria-hidden className="h-4 w-4" />
        </Button>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-1 p-2 pl-3">
      <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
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
        onClick={onRequestDelete}
      >
        <Trash2 aria-hidden className="h-4 w-4 text-danger" />
      </Button>
    </li>
  );
}

/** Inline confirmation so a destructive action is never one tap away. */
function DeleteConfirm<T extends NameListItem>({
  item,
  busy,
  title,
  warning,
  onCancel,
  onConfirm,
}: {
  item: T;
  busy: boolean;
  title: string;
  warning?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-label={title}
      className="rounded-card border border-danger/50 bg-card p-4"
    >
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">
        {warning ?? `"${item.name}" will be removed`}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" disabled={busy} onClick={onConfirm}>
          Delete
        </Button>
      </div>
    </div>
  );
}

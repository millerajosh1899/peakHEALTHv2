"use client";

import { NotesInput } from "./Input";
import { Sheet, SheetContent } from "./Sheet";

/** A sheet with a debounced notes editor, used for workout- and exercise-level notes. */
export function NotesSheet({
  open,
  onOpenChange,
  title,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  value: string;
  onSave: (value: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={title}>
        <NotesInput
          value={value}
          onSave={onSave}
          placeholder="Write a note…"
          ariaLabel={title}
          className="min-h-40"
        />
      </SheetContent>
    </Sheet>
  );
}
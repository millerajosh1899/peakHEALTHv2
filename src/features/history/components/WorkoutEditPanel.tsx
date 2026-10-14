"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { Workout } from "@/lib/db-types";
import { formatMmSs } from "@/lib/dates";
import { updateWorkoutFields, updateWorkoutScope } from "../edit-repo";

export interface EditOption {
  id: string;
  label: string;
}

/**
 * §7.7 edit mode, workout-level fields: date/time, duration, gym, focus and
 * notes.
 *
 * Changing the gym or the date rebuilds PR boards, because both affect PR-9
 * ordering and gym scope membership (PR-11). Renaming or re-noting does not.
 */
export function WorkoutEditPanel({
  workout,
  gyms,
  splitDays,
}: {
  workout: Workout;
  gyms: EditOption[];
  splitDays: EditOption[];
}) {
  const { show } = useToast();

  const [title, setTitle] = useState(workout.title);
  const [focusLabel, setFocusLabel] = useState(workout.focus_label);
  const [notes, setNotes] = useState(workout.notes);
  const [gymId, setGymId] = useState(workout.gym_id ?? "");
  const [startedAt, setStartedAt] = useState(toLocalDateTimeInput(workout.started_at));
  const [duration, setDuration] = useState(
    workout.duration_seconds === null ? "" : formatMmSs(workout.duration_seconds),
  );
  const [busy, setBusy] = useState(false);

  const selectClass =
    "min-h-12 w-full rounded-card border border-hairline bg-raised px-3 text-sm text-fg";

  const save = async () => {
    setBusy(true);
    try {
      await updateWorkoutFields(workout, { title, focus_label: focusLabel, notes });

      const nextStart = fromLocalDateTimeInput(startedAt);
      const nextDuration = duration.trim() ? parseMmSs(duration) : null;

      const scopeChanged =
        gymId !== (workout.gym_id ?? "") || nextStart !== workout.started_at;

      await updateWorkoutScope(workout, {
        gym_id: gymId || null,
        gym_other: gymId ? null : workout.gym_other,
        started_at: nextStart,
        duration_seconds: nextDuration,
      });

      show({
        title: "Workout updated",
        description: scopeChanged
          ? "PR boards were rebuilt for the exercises in this workout."
          : undefined,
      });
    } catch (error) {
      show({
        title: "Could not save",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="card-edge space-y-4 rounded-card border border-accent bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">
        Editing workout
      </p>

      <Field label="Title" htmlFor="edit-title">
        <Input
          id="edit-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date and time" htmlFor="edit-started">
          <Input
            id="edit-started"
            type="datetime-local"
            value={startedAt}
            onChange={(event) => setStartedAt(event.target.value)}
          />
        </Field>
        <Field label="Duration (mm:ss)" htmlFor="edit-duration" hint="Leave blank if unknown.">
          <Input
            selectOnFocus
            id="edit-duration"
            value={duration}
            placeholder="45:00"
            onChange={(event) => setDuration(event.target.value)}
          />
        </Field>
      </div>

      <Field label="Gym" htmlFor="edit-gym">
        <select
          id="edit-gym"
          value={gymId}
          onChange={(event) => setGymId(event.target.value)}
          className={selectClass}
        >
          <option value="">No gym</option>
          {gyms.map((gym) => (
            <option key={gym.id} value={gym.id}>
              {gym.label}
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="Focus"
        htmlFor="edit-focus"
        hint="Typing a free-text focus clears the split-day link."
      >
        <Input
          id="edit-focus"
          value={focusLabel}
          list="edit-focus-options"
          onChange={(event) => setFocusLabel(event.target.value)}
        />
        <datalist id="edit-focus-options">
          {splitDays.map((day) => (
            <option key={day.id} value={day.label} />
          ))}
        </datalist>
      </Field>

      <Field label="Notes" htmlFor="edit-notes">
        <Textarea
          id="edit-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

/** `datetime-local` wants `yyyy-MM-ddTHH:mm` in **local** time. */
function toLocalDateTimeInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function fromLocalDateTimeInput(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

/** Parse `mm:ss` (or `h:mm:ss`) into seconds. Returns null when unparseable. */
function parseMmSs(value: string): number | null {
  const parts = value.split(":").map((part) => Number.parseInt(part, 10));
  if (parts.some((part) => !Number.isFinite(part))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

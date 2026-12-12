"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { MapPin, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useProfile } from "@/features/profile";
import { getNextDayForActiveSplit, listActiveSplitDays } from "@/features/splits";
import { ActiveWorkoutPrompt } from "@/features/workout/components/ActiveWorkoutPrompt";
import { startWorkout, useActiveWorkout, type StartWorkoutInput } from "@/features/workout";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { compareAlphabetical } from "@/lib/sort";
import { cn } from "@/lib/cn";

const OTHER = "__other__";
const CUSTOM = "__custom__";

/**
 * §7.2 Start Workout.
 *
 * Gym defaults to `profiles.last_gym_id`; focus defaults to the next day of the
 * active split (§8.4). §8.3: an already-active workout offers Resume or Discard
 * instead of starting a second one.
 */
export default function StartWorkoutPage() {
  const router = useRouter();
  const { show } = useToast();
  const profile = useProfile();
  const activeWorkout = useActiveWorkout();

  const gyms = useLiveQuery(
    () => listLive(db.gyms),
    [],
  );
  const splitDays = useLiveQuery(() => listActiveSplitDays(), []);
  const nextDay = useLiveQuery(() => getNextDayForActiveSplit(), []);

  const [gymChoice, setGymChoice] = useState<string | null>(null);
  const [gymOther, setGymOther] = useState("");
  const [focusChoice, setFocusChoice] = useState<string | null>(null);
  const [focusCustom, setFocusCustom] = useState("");
  const [busy, setBusy] = useState(false);

  if (activeWorkout && !busy) return <ActiveWorkoutPrompt workout={activeWorkout} />;
  if (!gyms || !splitDays || !profile) {
    // Static chrome prerenders; only the form waits on data (see dashboard).
    return (
      <div className="page">
        <h1 className="text-title font-medium">Start workout</h1>
        <p className="mt-1 text-[13px] text-muted">
          Pick where you are and what you are training
        </p>
        <Skeleton className="mt-6 h-64 w-full" />
      </div>
    );
  }

  const sortedGyms = [...gyms].sort((a, b) => compareAlphabetical(a.name, b.name));
  const resolvedGymId = gymChoice ?? profile.last_gym_id ?? "";
  const resolvedFocusDayId = focusChoice ?? nextDay?.id ?? "";

  const focusLabel =
    resolvedFocusDayId === CUSTOM
      ? focusCustom.trim()
      : (splitDays.find((day) => day.id === resolvedFocusDayId)?.name ?? "Custom");

  const begin = async () => {
    const input: StartWorkoutInput = {
      focusLabel: focusLabel || "Custom",
      gymId: resolvedGymId && resolvedGymId !== OTHER ? resolvedGymId : null,
      gymOther: resolvedGymId === OTHER ? gymOther.trim() || null : null,
      splitDayId:
        resolvedFocusDayId && resolvedFocusDayId !== CUSTOM ? resolvedFocusDayId : null,
    };

    setBusy(true);
    try {
      await startWorkout(input);
      router.push("/workout/live/");
    } catch (error) {
      show({
        title: "Could not start the workout",
        description: error instanceof Error ? error.message : "Unknown error",
        tone: "error",
      });
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <h1 className="text-title font-medium">Start workout</h1>
      <p className="mt-1 text-[13px] text-muted">
        Pick where you are and what you are training
      </p>

      <form
        className="mt-6 space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void begin();
        }}
      >
        <Field label="Gym" htmlFor="start-gym">
          <div className="relative">
            <MapPin
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <select
              id="start-gym"
              value={resolvedGymId}
              onChange={(event) => setGymChoice(event.target.value)}
              className="min-h-12 w-full rounded-control border border-hairline bg-card pl-9 pr-3 text-sm text-fg"
            >
              <option value="">No gym</option>
              {sortedGyms.map((gym) => (
                <option key={gym.id} value={gym.id}>
                  {gym.name}
                </option>
              ))}
              <option value={OTHER}>Other…</option>
            </select>
          </div>
        </Field>

        {resolvedGymId === OTHER && (
          <Field label="Gym name" htmlFor="start-gym-other">
            <Input
              id="start-gym-other"
              value={gymOther}
              placeholder="e.g. Hotel gym"
              onChange={(event) => setGymOther(event.target.value)}
            />
          </Field>
        )}

        <Field
          label="Focus"
          hint={
            nextDay
              ? `Next up in your split: ${nextDay.name}`
              : "No split is active, so this will be a custom workout"
          }
        >
          <div className="grid grid-cols-3 gap-2">
            {splitDays.map((day) => {
              const selected = resolvedFocusDayId === day.id;
              return (
                <button
                  key={day.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFocusChoice(day.id)}
                  className={cn(
                    "flex min-h-12 items-center justify-center gap-1 rounded-control border px-2 text-center text-sm font-medium transition-colors duration-[120ms] ease-out-soft",
                    selected
                      ? "border-accent/50 bg-accent-soft text-accent-ink"
                      : "border-hairline bg-card text-fg hover:bg-raised",
                  )}
                >
                  {day.name}
                  {day.id === nextDay?.id && (
                    <span className="text-xs text-muted">next</span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={resolvedFocusDayId === CUSTOM}
              onClick={() => setFocusChoice(CUSTOM)}
              className={cn(
                "flex min-h-12 items-center justify-center rounded-control border px-2 text-sm font-medium transition-colors duration-[120ms] ease-out-soft",
                resolvedFocusDayId === CUSTOM
                  ? "border-accent/50 bg-accent-soft text-accent-ink"
                  : "border-hairline bg-card text-fg hover:bg-raised",
              )}
            >
              Custom
            </button>
          </div>
        </Field>

        {resolvedFocusDayId === CUSTOM && (
          <Field label="Focus name" htmlFor="start-focus-custom">
            <Input
              id="start-focus-custom"
              value={focusCustom}
              placeholder="e.g. Arms"
              onChange={(event) => setFocusCustom(event.target.value)}
            />
          </Field>
        )}

        <Button type="submit" size="lg" disabled={busy} className="w-full sm:w-auto">
          <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          Begin workout
        </Button>
      </form>
    </div>
  );
}

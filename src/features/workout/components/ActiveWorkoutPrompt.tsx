"use client";

import { AlertTriangle, Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { Workout } from "@/lib/db-types";
import { deleteWorkout } from "../repo";

/**
 * §7.2: "If a workout is already active, don't create a new one. Offer to
 * **Resume** it or **Discard** it (discard needs a confirmation)."
 *
 * §8.3 is enforced in the repo as well, so this is the friendly path and the
 * repo is the guarantee.
 */
export function ActiveWorkoutPrompt({ workout }: { workout: Workout }) {
  const router = useRouter();
  const { show } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div className="page">
      <h1 className="text-title font-medium">Workout in progress</h1>

      <div className="card-edge mt-4 rounded-card border border-hairline bg-card p-5">
        <p className="text-sm font-medium">{workout.focus_label}</p>
        <p className="mt-1 text-sm text-muted">
          {workout.status === "paused"
            ? "This workout is paused"
            : "This workout is still running"}
        </p>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button onClick={() => router.push("/workout/live/")} className="sm:flex-1">
            <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Resume
          </Button>
          <Button
            variant="outline"
            onClick={() => setConfirming(true)}
            className="sm:flex-1"
          >
            <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Discard
          </Button>
        </div>

        {confirming && (
          <div
            role="alertdialog"
            aria-label="Discard workout"
            className="mt-4 rounded-control border border-danger/50 p-3"
          >
            <p className="flex items-center gap-2 text-sm font-medium">
              <AlertTriangle aria-hidden className="h-4 w-4 text-danger" strokeWidth={1.5} />
              Discard this workout?
            </p>
            <p className="mt-1 text-sm text-muted">
              Everything logged in it will be deleted. This cannot be undone.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await deleteWorkout(workout.id);
                    show({ title: "Workout discarded" });
                    setConfirming(false);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Discard
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

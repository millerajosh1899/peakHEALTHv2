"use client";

import { Play, RotateCcw, Square, Timer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/Sheet";
import { formatDuration } from "@/lib/dates";
import { useNow } from "@/lib/use-now";

/**
 * §7.3 rest stopwatch, opened from a button in the live workout header.
 *
 * The state lives here (the header stays mounted for the whole workout), so the
 * stopwatch keeps running while the sheet is closed. Derived from a start
 * timestamp + accumulated milliseconds, like the workout timer.
 */
export function RestTimerSheet() {
  const [running, setRunning] = useState(false);
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);

  const now = useNow(500, running);
  const totalMs =
    accumulatedMs + (running && startedAtMs !== null ? now.getTime() - startedAtMs : 0);

  const start = () => {
    setStartedAtMs(Date.now());
    setRunning(true);
  };
  const pause = () => {
    setAccumulatedMs(totalMs);
    setStartedAtMs(null);
    setRunning(false);
  };
  const reset = () => {
    setAccumulatedMs(0);
    setStartedAtMs(null);
    setRunning(false);
  };

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Rest timer">
          <Timer aria-hidden className="h-4 w-4" strokeWidth={1.5} />
        </Button>
      </SheetTrigger>
      <SheetContent title="Rest timer" description="Track rest between sets.">
        <div className="flex flex-col items-center gap-6 py-6">
          <p className="tnum text-6xl font-medium leading-none">
            {formatDuration(Math.floor(totalMs / 1000))}
          </p>
          <div className="flex items-center gap-2">
            {running ? (
              <Button size="lg" variant="outline" onClick={pause}>
                <Square aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                Pause
              </Button>
            ) : (
              <Button size="lg" onClick={start}>
                <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                Start
              </Button>
            )}
            <Button size="lg" variant="ghost" onClick={reset}>
              <RotateCcw aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              Reset
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
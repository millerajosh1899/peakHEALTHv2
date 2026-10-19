"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell, Play, Trophy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  buildBodyWeightSeries,
  changeFromSevenDaysAgo,
  latestPoint,
} from "@/features/analytics/logic/body-weight";
import { LogWeightSheet, listBodyWeights } from "@/features/bodyweight";
import { MetricTiles } from "@/features/dashboard/components/MetricTiles";
import { computeStreak } from "@/features/dashboard/logic/streak";
import { HistoryCard, listHistoryEntries } from "@/features/history";
import { useProfile } from "@/features/profile";
import { getNextDayForActiveSplit } from "@/features/splits";
import { listCompletedWorkoutDays } from "@/features/workout";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { localDayKey, localMonthKey, nowIso } from "@/lib/dates";

/** §7.1 Dashboard: metric tiles, Start Workout, and the 3 most recent workouts. */
export default function DashboardPage() {
  const router = useRouter();
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);

  const completedWorkouts = useLiveQuery(() => listCompletedWorkoutDays(), []);
  const weights = useLiveQuery(() => listBodyWeights(), []);
  const nextDay = useLiveQuery(() => getNextDayForActiveSplit(), []);
  // Only three cards are shown, so only three workouts are summarised. This used
  // to load every set in the database to build all 182 summaries.
  const recent = useLiveQuery(() => listHistoryEntries({ limit: 3 }), []);
  const muscleGroups = useLiveQuery(
    () => listLive(db.muscle_groups),
    [],
  );

  const today = localDayKey(nowIso());

  const completedDays = useMemo(
    () => (completedWorkouts ?? []).map((workout) => localDayKey(workout.started_at)),
    [completedWorkouts],
  );

  const streak = useMemo(
    () => computeStreak(completedDays, today),
    [completedDays, today],
  );

  const thisMonth = useMemo(
    () =>
      (completedWorkouts ?? []).filter(
        (workout) => localMonthKey(workout.started_at) === localMonthKey(today),
      ).length,
    [completedWorkouts, today],
  );

  const series = useMemo(
    () =>
      buildBodyWeightSeries(
        (weights ?? []).map((entry) => ({
          measuredAt: entry.measured_at,
          weight: entry.weight,
        })),
      ),
    [weights],
  );
  const latest = latestPoint(series);
  const change = changeFromSevenDaysAgo(series);

  if (!completedWorkouts || !weights || !recent || !muscleGroups) {
    // Keep the static chrome (header, section title) in the prerendered HTML —
    // a bare full-page skeleton contains no text, so the LCP element used to be
    // post-query content and LCP lagged FCP by seconds on a throttled phone.
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
        <header className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-card bg-accent-soft">
            <Dumbbell aria-hidden className="h-6 w-6 text-accent" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              {profile?.username ? `Hey, ${profile.username}` : "PeakHealth"}
            </h1>
            <p className="text-sm text-muted">Your training ledger</p>
          </div>
        </header>
        <Skeleton className="mt-6 h-32 w-full" />
        <section className="mt-6">
          <h2 className="text-sm font-semibold">Recent workouts</h2>
          <Skeleton className="mt-3 h-24 w-full" />
        </section>
      </div>
    );
  }

  const muscleGroupNames = Object.fromEntries(
    muscleGroups.map((group) => [group.id, group.name]),
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <header className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-card bg-accent-soft">
          <Dumbbell aria-hidden className="h-6 w-6 text-accent" />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {profile?.username ? `Hey, ${profile.username}` : "PeakHealth"}
          </h1>
          <p className="text-sm text-muted">Your training ledger</p>
        </div>
      </header>

      <div className="mt-6">
        <MetricTiles
          streak={streak}
          workoutsThisMonth={thisMonth}
          latestWeightLbs={latest?.weight}
          changeFromSevenDaysAgo={change}
          sparklineValues={series.slice(-14).map((point) => point.weight)}
          unit={unit}
          onLogWeight={() => setWeightSheetOpen(true)}
        />
      </div>

      <Card className="mt-3">
        <CardHeader>
          <CardTitle>Start a workout</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted">
            Next up:{" "}
            <span className="font-medium text-fg">
              {nextDay?.name ?? "Custom workout"}
            </span>
            {!nextDay && " — no split is active"}
          </p>
          <Button size="lg" className="w-full" onClick={() => router.push("/workout/start/")}>
            <Play aria-hidden className="h-5 w-5" />
            Start workout
          </Button>
        </CardContent>
      </Card>

      <section className="mt-6">
        <h2 className="text-sm font-semibold">Recent workouts</h2>
        {recent.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              icon={Trophy}
              title="No workouts yet"
              description="Finish a workout and it will appear here with its volume and muscle split."
              action={
                <Button onClick={() => router.push("/workout/start/")}>
                  Start your first
                </Button>
              }
            />
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {recent.slice(0, 3).map((entry) => (
              <HistoryCard
                key={entry.workout.id}
                entry={entry}
                unit={unit}
                muscleGroupNames={muscleGroupNames}
              />
            ))}
            {completedWorkouts.length > 3 && (
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => router.push("/history/")}
              >
                View all {completedWorkouts.length} workouts
              </Button>
            )}
          </div>
        )}
      </section>

      <LogWeightSheet
        open={weightSheetOpen}
        onOpenChange={setWeightSheetOpen}
        latestWeightLbs={latest?.weight}
      />
    </div>
  );
}



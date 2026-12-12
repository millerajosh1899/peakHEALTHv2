"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Play, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FeaturedCard } from "@/components/ui/FeaturedCard";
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
import { formatDateMedium, localDayKey, localMonthKey, nowIso } from "@/lib/dates";

/**
 * §7.1 Dashboard: the next session, three figures, and the last three workouts.
 *
 * v5: the title is the day, not a greeting. On a wide screen the session panel
 * leads on the left and the recent list is a narrow column beside it, so the
 * screen is not four equal blocks.
 */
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
  const muscleGroups = useLiveQuery(() => listLive(db.muscle_groups), []);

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
    // Keep static text (the section title) in the prerendered HTML so the LCP
    // element paints early on a throttled phone; the top bar already supplies
    // the brand.
    return (
      <div className="page">
        <Skeleton className="h-32 w-full" />
        <section className="mt-6">
          <h2 className="text-sm text-muted">Recent workouts</h2>
          <Skeleton className="mt-3 h-24 w-full" />
        </section>
      </div>
    );
  }

  const muscleGroupNames = Object.fromEntries(
    muscleGroups.map((group) => [group.id, group.name]),
  );

  const nextDayMuscles = (nextDay?.muscle_group_ids ?? [])
    .map((id) => muscleGroupNames[id])
    .filter((name): name is string => Boolean(name));

  return (
    <div className="page">
      <header className="flex items-baseline justify-between gap-3">
        <h1 className="tnum text-2xl font-medium md:text-title">{formatDateMedium(nowIso())}</h1>
        <p className="shrink-0 text-sm text-muted">
          {streak > 0 ? `${streak} day streak` : "No streak yet"}
        </p>
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <FeaturedCard className="p-5 md:p-6">
            <p className="text-xs text-muted">Next session</p>
            <h2 className="mt-2 text-2xl font-medium leading-tight">
              {nextDay?.name ?? "Custom workout"}
            </h2>
            {nextDayMuscles.length > 0 ? (
              <p className="mt-1.5 text-[13px] text-muted">{nextDayMuscles.join(" · ")}</p>
            ) : (
              <p className="mt-1.5 text-[13px] text-muted">No split is active</p>
            )}
            <Button
              size="lg"
              className="mt-5 w-full sm:w-auto"
              onClick={() => router.push("/workout/start/")}
            >
              <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              Start workout
            </Button>
          </FeaturedCard>

          <MetricTiles
            streak={streak}
            workoutsThisMonth={thisMonth}
            latestWeightLbs={latest?.weight}
            changeFromSevenDaysAgo={change}
            unit={unit}
            onLogWeight={() => setWeightSheetOpen(true)}
          />
        </div>

        <section className="min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xs text-muted">Recent workouts</h2>
            <Link
              href="/history/"
              className="text-xs text-muted transition-colors duration-[120ms] ease-out-soft hover:text-fg"
            >
              All workouts
            </Link>
          </div>
          {recent.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                icon={Trophy}
                title="No workouts yet"
                description="Finish a session and its volume and muscle split appear here."
                action={
                  <Button variant="secondary" onClick={() => router.push("/workout/start/")}>
                    Start your first
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {recent.slice(0, 3).map((entry) => (
                <li key={entry.workout.id}>
                  <HistoryCard entry={entry} unit={unit} muscleGroupNames={muscleGroupNames} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <LogWeightSheet
        open={weightSheetOpen}
        onOpenChange={setWeightSheetOpen}
        latestWeightLbs={latest?.weight}
      />
    </div>
  );
}

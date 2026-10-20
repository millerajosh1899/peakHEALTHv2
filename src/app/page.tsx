"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Play, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FeaturedCard } from "@/components/ui/FeaturedCard";
import { IconTile } from "@/components/ui/IconTile";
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
    // Keep static text (the section title) in the prerendered HTML so the LCP
    // element paints early on a throttled phone; the top bar already supplies
    // the brand.
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
        <Skeleton className="h-32 w-full" />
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

  const nextDayMuscles = (nextDay?.muscle_group_ids ?? [])
    .map((id) => muscleGroupNames[id])
    .filter((name): name is string => Boolean(name));
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {greeting}
            {profile?.username ? `, ${profile.username}` : ""}
          </h1>
          <p className="mt-1 text-sm text-muted">Ready for your next session?</p>
        </div>
        <p className="shrink-0 text-sm text-muted">{formatDateMedium(nowIso())}</p>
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

      <FeaturedCard className="mt-6 p-5">
        <div className="flex items-center gap-3">
          <IconTile icon={Play} />
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Your next workout
            </p>
            <h2 className="mt-1 truncate font-display text-2xl font-bold leading-tight">
              {nextDay?.name ?? "Custom workout"}
            </h2>
          </div>
        </div>
        {nextDayMuscles.length > 0 && (
          <p className="mt-3 text-sm text-muted">{nextDayMuscles.join(" • ")}</p>
        )}
        {!nextDay && <p className="mt-1 text-xs text-muted">No split is active.</p>}
        <Button size="lg" className="mt-4 w-full" onClick={() => router.push("/workout/start/")}>
          <Play aria-hidden className="h-5 w-5" />
          Start New Workout
        </Button>
      </FeaturedCard>

      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Recent workouts</h2>
          <Link href="/history/" className="text-xs font-medium text-accent">
            View All →
          </Link>
        </div>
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



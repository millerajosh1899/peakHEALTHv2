"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { PrRecord, WeightUnit } from "@/lib/db-types";
import { Skeleton } from "@/components/ui/Skeleton";
import { AnalyticsSection } from "./AnalyticsSection";
import type { FilterOptions } from "./SectionFilterBar";
import { useSectionState } from "../useSectionState";
import {
  exerciseProgress,
  muscleBreakdown,
  muscleByPeriod,
  workoutMetrics,
} from "../logic/aggregations";
import type { AnalyticsFilters, AnalyticsSnapshot, SetFact } from "../logic/flatten";

/** Chart panels are dynamically imported: recharts loads on first render. */
const chartFallback = () => <Skeleton className="h-64 w-full" />;

const ExerciseProgressPanel = dynamic(
  () => import("./dashboards/ExerciseProgressPanel").then((m) => m.ExerciseProgressPanel),
  { loading: chartFallback },
);
const MuscleGroupsPanel = dynamic(
  () => import("./dashboards/MuscleGroupsPanel").then((m) => m.MuscleGroupsPanel),
  { loading: chartFallback },
);
const PrBoardPanel = dynamic(
  () => import("./dashboards/PrBoardPanel").then((m) => m.PrBoardPanel),
  { loading: chartFallback },
);
const WorkoutMetricsPanel = dynamic(
  () => import("./dashboards/WorkoutMetricsPanel").then((m) => m.WorkoutMetricsPanel),
  { loading: chartFallback },
);

export interface SectionProps {
  snapshot: AnalyticsSnapshot;
  /** Facts already flattened and filtered by the dashboard-wide filters. */
  facts: SetFact[];
  filters: AnalyticsFilters;
  options: FilterOptions;
  names: {
    gyms: Record<string, string>;
    muscles: Record<string, string>;
    equipment: Record<string, string>;
    exercises: Record<string, string>;
    focus: Map<string, string>;
  };
  unit: WeightUnit;
  prRecords: PrRecord[];
  bodyWeights: Array<{ measuredAt: string; weight: number }>;
}

/** A1 Exercise Progress. */
export function ExerciseProgressSection({ facts, filters, names, unit }: SectionProps) {
  const [state, setState] = useSectionState("a1");
  const [open, setOpen] = useState(true);
  const [series, setSeries] = useState<"bestWeight" | "e1rm" | "volume">("bestWeight");

  const rows = useMemo(
    () => (filters.exerciseId ? exerciseProgress(facts) : []),
    [facts, filters.exerciseId],
  );

  return (
    <AnalyticsSection
      title="Exercise Progress"
      description="Top-set weight, estimated 1RM and session volume over time"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      {!filters.exerciseId ? (
        <p className="text-sm text-muted">
          Choose an exercise in the dashboard filters to see its progress.
        </p>
      ) : (
        <ExerciseProgressPanel
          rows={rows}
          view={state.view}
          series={series}
          onSeriesChange={setSeries}
          unit={unit}
          gymNames={names.gyms}
        />
      )}
    </AnalyticsSection>
  );
}

/** A2 PR Board & History. */
export function PrBoardSection({ filters, names, unit, prRecords }: SectionProps) {
  const [state, setState] = useSectionState("a2");
  const [open, setOpen] = useState(true);

  const scope = filters.gymId ?? "overall";

  const records = useMemo(
    () =>
      prRecords
        .filter((record) => record.exercise_id === filters.exerciseId)
        .filter((record) => record.scope === scope)
        .sort((a, b) => (a.achieved_at < b.achieved_at ? -1 : 1)),
    [prRecords, filters.exerciseId, scope],
  );

  return (
    <AnalyticsSection
      title="PR Board & History"
      description="Active records on the Pareto frontier, plus every PR ever set"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      {!filters.exerciseId ? (
        <p className="text-sm text-muted">
          Choose an exercise in the dashboard filters to see its PR board.
        </p>
      ) : (
        <PrBoardPanel
          records={records}
          view={state.view}
          unit={unit}
          scopeLabel={scope === "overall" ? "Overall" : (names.gyms[scope] ?? "Gym")}
        />
      )}
    </AnalyticsSection>
  );
}

/** A3 Muscle Groups. */
export function MuscleGroupsSection({ facts, names, unit }: SectionProps) {
  const [state, setState] = useSectionState("a3");
  const [open, setOpen] = useState(true);

  const rows = useMemo(() => muscleBreakdown(facts), [facts]);
  const byPeriod = useMemo(() => muscleByPeriod(facts, "week"), [facts]);

  return (
    <AnalyticsSection
      title="Muscle Groups"
      description="Where your volume actually goes, split evenly across each exercise's groups"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <MuscleGroupsPanel
        rows={rows}
        byPeriod={byPeriod}
        view={state.view}
        unit={unit}
        muscleNames={names.muscles}
      />
    </AnalyticsSection>
  );
}

/** A4 Workout Metrics. */
export function WorkoutMetricsSection({ snapshot, facts, names, unit }: SectionProps) {
  const [state, setState] = useSectionState("a4");
  const [open, setOpen] = useState(true);
  const [metric, setMetric] = useState<"volume" | "duration" | "reps">("volume");

  const rows = useMemo(() => workoutMetrics(facts), [facts]);

  // Durations come from the workout rows, not the sets.
  const durations = useMemo(
    () => new Map(snapshot.workouts.map((workout) => [workout.id, workout.duration_seconds])),
    [snapshot.workouts],
  );

  return (
    <AnalyticsSection
      title="Workout Metrics"
      description="Volume, duration and reps for each session"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <WorkoutMetricsPanel
        rows={rows}
        view={state.view}
        unit={unit}
        durations={durations}
        focusByWorkout={names.focus}
        metric={metric}
        onMetricChange={setMetric}
      />
    </AnalyticsSection>
  );
}

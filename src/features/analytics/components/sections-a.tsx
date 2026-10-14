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
import { flattenSets, NO_FACTS, type AnalyticsSnapshot } from "../logic/flatten";
import { toAnalyticsFilters } from "../logic/section-filters";

/**
 * Chart panels are dynamically imported: recharts is ~125 KB gzipped, and it
 * should only download when a user actually opens a dashboard, never as part
 * of this route's first-load JS. Sections unmount their children while
 * collapsed (Radix), so the chunk loads on first expand and the skeleton
 * bridges the fetch.
 */
const chartFallback = () => <Skeleton className="h-64 w-full" />;

const ExerciseProgressPanel = dynamic(
  () =>
    import("./dashboards/ExerciseProgressPanel").then((m) => m.ExerciseProgressPanel),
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
  () =>
    import("./dashboards/WorkoutMetricsPanel").then((m) => m.WorkoutMetricsPanel),
  { loading: chartFallback },
);

export interface SectionProps {
  snapshot: AnalyticsSnapshot;
  options: FilterOptions;
  names: {
    gyms: Record<string, string>;
    muscles: Record<string, string>;
    equipment: Record<string, string>;
    exercises: Record<string, string>;
    focus: Map<string, string>;
  };
  unit: WeightUnit;
  /** Today's local day key, resolved once by the page. */
  today: string;
  /** PR records, loaded once for A2. */
  prRecords: PrRecord[];
  /** Body weight entries, loaded once for A8. */
  bodyWeights: Array<{ measuredAt: string; weight: number }>;
}

/** A1 Exercise Progress. Open by default, so it is the one section that always runs. */
export function ExerciseProgressSection({ snapshot, options, names, unit, today }: SectionProps) {
  const [state, setState] = useSectionState("a1");
  const [open, setOpen] = useState(true);
  const [series, setSeries] = useState<"bestWeight" | "e1rm" | "volume">("bestWeight");

  // A collapsed dashboard does no work: `flattenSets` is the one expensive step,
  // and every aggregation below it is linear in the facts it returns.
  const facts = useMemo(
    () => (open ? flattenSets(snapshot, toAnalyticsFilters(state, today)) : NO_FACTS),
    [open, snapshot, state, today],
  );

  const rows = useMemo(
    () =>
      exerciseProgress(
        state.exerciseId ? facts.filter((fact) => fact.exerciseId === state.exerciseId) : [],
      ),
    [facts, state.exerciseId],
  );

  return (
    <AnalyticsSection
      id="a1"
      code="A1"
      title="Exercise Progress"
      description="Top-set weight, estimated 1RM and session volume over time"
      filters={["date", "exercise", "gym", "setType"]}
      options={options}
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      {!state.exerciseId ? (
        <p className="text-sm text-muted">Choose an exercise above to see its progress.</p>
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
export function PrBoardSection({ options, names, unit, prRecords }: SectionProps) {
  const [state, setState] = useSectionState("a2");
  const [open, setOpen] = useState(false);

  // §7.8 A2: the gym filter selects Overall or one gym's board.
  const scope = state.gymId ?? "overall";

  const records = useMemo(
    () =>
      prRecords
        .filter((record) => record.exercise_id === state.exerciseId)
        .filter((record) => record.scope === scope)
        .sort((a, b) => (a.achieved_at < b.achieved_at ? -1 : 1)),
    [prRecords, state.exerciseId, scope],
  );

  return (
    <AnalyticsSection
      id="a2"
      code="A2"
      title="PR Board & History"
      description="Active records on the Pareto frontier, plus every PR ever set"
      filters={["exercise", "gym"]}
      options={options}
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      {!state.exerciseId ? (
        <p className="text-sm text-muted">Choose an exercise above to see its PR board.</p>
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
export function MuscleGroupsSection({ snapshot, options, names, unit, today }: SectionProps) {
  const [state, setState] = useSectionState("a3");
  const [open, setOpen] = useState(false);

  const facts = useMemo(
    () => (open ? flattenSets(snapshot, toAnalyticsFilters(state, today)) : NO_FACTS),
    [open, snapshot, state, today],
  );

  const rows = useMemo(() => muscleBreakdown(facts), [facts]);
  const byPeriod = useMemo(() => muscleByPeriod(facts, "week"), [facts]);

  return (
    <AnalyticsSection
      id="a3"
      code="A3"
      title="Muscle Groups"
      description="Where your volume actually goes, split evenly across each exercise's groups"
      filters={["date", "gym", "split", "equipment", "setType"]}
      options={options}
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
export function WorkoutMetricsSection({ snapshot, options, names, unit, today }: SectionProps) {
  const [state, setState] = useSectionState("a4");
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<"volume" | "duration" | "reps">("volume");

  const facts = useMemo(
    () => (open ? flattenSets(snapshot, toAnalyticsFilters(state, today)) : NO_FACTS),
    [open, snapshot, state, today],
  );
  const rows = useMemo(() => workoutMetrics(facts), [facts]);

  // §7.8: durations come from the workout rows, not the sets.
  const durations = useMemo(
    () => new Map(snapshot.workouts.map((workout) => [workout.id, workout.duration_seconds])),
    [snapshot.workouts],
  );

  return (
    <AnalyticsSection
      id="a4"
      code="A4"
      title="Workout Metrics"
      description="Volume, duration and reps for each session"
      filters={["date", "gym", "split"]}
      options={options}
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

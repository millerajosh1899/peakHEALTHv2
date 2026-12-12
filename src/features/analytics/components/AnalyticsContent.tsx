"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfile } from "@/features/profile";
import { localDayKey, nowIso } from "@/lib/dates";
import { loadAnalyticsData } from "../repo";
import { flattenSets, type SetFact } from "../logic/flatten";
import { toAnalyticsFilters } from "../logic/section-filters";
import { useSectionState } from "../useSectionState";
import { AnalyticsKpis } from "./AnalyticsKpis";
import { BodyWeightTrendCard } from "./BodyWeightTrendCard";
import { GlobalFilterBar } from "./GlobalFilterBar";
import {
  ExerciseProgressSection,
  MuscleGroupsSection,
  PrBoardSection,
  WorkoutMetricsSection,
  type SectionProps,
} from "./sections-a";
import {
  BodyWeightSection,
  CardioSection,
  EquipmentSection,
  TrainingLoadSection,
} from "./sections-b";

type AnalyticsTab = "overview" | "exercise" | "muscles" | "workouts" | "bodyweight";

const TABS: ReadonlyArray<{ id: AnalyticsTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "exercise", label: "Exercise" },
  { id: "muscles", label: "Muscle groups" },
  { id: "workouts", label: "Workouts" },
  { id: "bodyweight", label: "Body weight" },
];

/**
 * §7.8 Analytics: A1–A8 as collapsible dashboards.
 *
 * The snapshot is loaded **once** and passed down, so the eight dashboards share
 * a single read of the database. `loadAnalyticsData` reads each table exactly
 * once — previously five separate queries re-read `exercises` three times and
 * `workouts` twice, and the first paint waited on the slowest of the five.
 *
 * Only **A1 is open by default**, and a collapsed section skips its aggregation
 * entirely (see `sections-a`), so opening this route costs one flatten rather
 * than eight.
 */
export function AnalyticsContent() {
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";

  const data = useLiveQuery(() => loadAnalyticsData(), []);

  // Resolved once so every section agrees on "today" for its date presets.
  const today = localDayKey(nowIso());

  // Dashboard-wide scope for the overview KPI cards, persisted like the sections.
  const [globalState, setGlobalState] = useSectionState("global");
  const [tab, setTab] = useState<AnalyticsTab>("overview");
  const globalFilters = useMemo(
    () => toAnalyticsFilters(globalState, today),
    [globalState, today],
  );
  const globalFacts = useMemo<SetFact[]>(() => {
    if (!data) return [];
    return flattenSets(data.snapshot, globalFilters);
  }, [data, globalFilters]);

  const props = useMemo<SectionProps | null>(() => {
    if (!data) return null;
    return {
      snapshot: data.snapshot,
      options: data.options,
      names: data.names,
      unit,
      today,
      prRecords: data.prRecords,
      bodyWeights: data.bodyWeights,
    };
  }, [data, unit, today]);

  if (!props) return <Skeleton className="h-96 w-full" />;

  const hasAnyWorkout = props.snapshot.workouts.some(
    (workout) => workout.deleted_at === null && workout.status === "completed",
  );
  // Body weight stands on its own: weigh-ins alone are enough to show a trend.
  const hasAnyData = hasAnyWorkout || props.bodyWeights.length > 0;

  if (!hasAnyData) {
    return (
      <EmptyState
        title="Nothing to analyse yet"
        description="Finish a workout or log your weight and these dashboards fill in on their own"
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* One scrolling row on a phone, so the five tabs never break into two
          ragged lines. */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <SegmentedControl
          className="min-w-max flex-nowrap"
          options={TABS.map((item) => ({ value: item.id, label: item.label }))}
          selected={tab}
          onSelect={setTab}
        />
      </div>

      {tab === "overview" && (
        <>
          <GlobalFilterBar state={globalState} onChange={setGlobalState} options={props.options} />
          <AnalyticsKpis
            facts={globalFacts}
            prRecords={props.prRecords}
            unit={unit}
            filters={globalFilters}
          />
          <BodyWeightTrendCard bodyWeights={props.bodyWeights} unit={unit} today={today} />
        </>
      )}

      {tab === "exercise" && (
        <>
          <ExerciseProgressSection {...props} />
          <PrBoardSection {...props} />
        </>
      )}

      {tab === "muscles" && (
        <>
          <MuscleGroupsSection {...props} />
          <EquipmentSection {...props} />
        </>
      )}

      {tab === "workouts" && (
        <>
          <WorkoutMetricsSection {...props} />
          <TrainingLoadSection {...props} />
          <CardioSection {...props} />
        </>
      )}

      {tab === "bodyweight" && <BodyWeightSection {...props} />}
    </div>
  );
}

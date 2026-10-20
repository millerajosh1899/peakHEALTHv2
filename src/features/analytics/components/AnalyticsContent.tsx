"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfile } from "@/features/profile";
import { localDayKey, nowIso } from "@/lib/dates";
import { loadAnalyticsData } from "../repo";
import { flattenSets, type SetFact } from "../logic/flatten";
import { toAnalyticsFilters } from "../logic/section-filters";
import { useSectionState } from "../useSectionState";
import { AnalyticsKpis } from "./AnalyticsKpis";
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
      facts: globalFacts,
      filters: globalFilters,
      options: data.options,
      names: data.names,
      unit,
      prRecords: data.prRecords,
      bodyWeights: data.bodyWeights,
    };
  }, [data, unit, globalFacts, globalFilters]);

  if (!props) return <Skeleton className="m-4 h-96" />;

  const hasAnyWorkout = props.snapshot.workouts.some(
    (workout) => workout.deleted_at === null && workout.status === "completed",
  );

  if (!hasAnyWorkout) {
    return (
      <EmptyState
        title="Nothing to analyse yet"
        description="Finish a workout and these dashboards will fill in automatically."
      />
    );
  }

  return (
    <div className="space-y-3">
      <GlobalFilterBar state={globalState} onChange={setGlobalState} options={props.options} />
      <AnalyticsKpis
        facts={globalFacts}
        prRecords={props.prRecords}
        unit={unit}
        filters={globalFilters}
      />
      <ExerciseProgressSection {...props} />
      <PrBoardSection {...props} />
      <MuscleGroupsSection {...props} />
      <WorkoutMetricsSection {...props} />
      <TrainingLoadSection {...props} />
      <EquipmentSection {...props} />
      <CardioSection {...props} />
      <BodyWeightSection {...props} />
    </div>
  );
}

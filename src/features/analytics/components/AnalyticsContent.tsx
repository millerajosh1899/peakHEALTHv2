"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfile } from "@/features/profile";
import { localDayKey, nowIso } from "@/lib/dates";
import {
  loadAnalyticsSnapshot,
  loadBodyWeightEntries,
  loadFilterOptions,
  loadNameMaps,
  loadPrRecords,
} from "../repo";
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
 * a single read of the database and each one memoizes only its own filtered
 * facts. That is what keeps "analytics over 10k sets" to one pass over the data.
 */
export function AnalyticsContent() {
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";

  const snapshot = useLiveQuery(() => loadAnalyticsSnapshot(), []);
  const options = useLiveQuery(() => loadFilterOptions(), []);
  const names = useLiveQuery(() => loadNameMaps(), []);
  const prRecords = useLiveQuery(() => loadPrRecords(), []);
  const bodyWeights = useLiveQuery(() => loadBodyWeightEntries(), []);

  // Resolved once so every section agrees on "today" for its date presets.
  const today = localDayKey(nowIso());

  const props = useMemo<SectionProps | null>(() => {
    if (!snapshot || !options || !names || !prRecords || !bodyWeights) return null;
    return { snapshot, options, names, unit, today, prRecords, bodyWeights };
  }, [snapshot, options, names, prRecords, bodyWeights, unit, today]);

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

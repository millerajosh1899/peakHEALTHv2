"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { AnalyticsSection } from "./AnalyticsSection";
import { useSectionState } from "../useSectionState";
import { cardioByPeriod, equipmentUsage, trainingLoad } from "../logic/aggregations-load";
import { buildBodyWeightSeries } from "../logic/body-weight";
import type { SectionProps } from "./sections-a";

/** See sections-a: chart panels (recharts) load on first render. */
const chartFallback = () => <Skeleton className="h-64 w-full" />;

const BodyWeightPanel = dynamic(
  () => import("./dashboards/BodyWeightPanel").then((m) => m.BodyWeightPanel),
  { loading: chartFallback },
);
const CardioPanel = dynamic(
  () => import("./dashboards/CardioPanel").then((m) => m.CardioPanel),
  { loading: chartFallback },
);
const EquipmentPanel = dynamic(
  () => import("./dashboards/EquipmentPanel").then((m) => m.EquipmentPanel),
  { loading: chartFallback },
);
const TrainingLoadPanel = dynamic(
  () => import("./dashboards/TrainingLoadPanel").then((m) => m.TrainingLoadPanel),
  { loading: chartFallback },
);

/** A5 Training Load Trends. */
export function TrainingLoadSection({ snapshot, facts, unit }: SectionProps) {
  const [state, setState] = useSectionState("a5");
  const [open, setOpen] = useState(true);

  const durations = useMemo(
    () => new Map(snapshot.workouts.map((workout) => [workout.id, workout.duration_seconds])),
    [snapshot.workouts],
  );

  const rows = useMemo(
    () => trainingLoad(facts, state.grain, durations),
    [facts, state.grain, durations],
  );

  return (
    <AnalyticsSection
      title="Training Load Trends"
      description="Workouts, volume and reps per period"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <TrainingLoadPanel rows={rows} view={state.view} unit={unit} />
    </AnalyticsSection>
  );
}

/** A6 Equipment Usage. */
export function EquipmentSection({ facts, names, unit }: SectionProps) {
  const [state, setState] = useSectionState("a6");
  const [open, setOpen] = useState(true);
  const [metric, setMetric] = useState<"sets" | "volume">("sets");

  const rows = useMemo(() => equipmentUsage(facts), [facts]);

  return (
    <AnalyticsSection
      title="Equipment Usage"
      description="How much work each piece of equipment carries"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <EquipmentPanel
        rows={rows}
        view={state.view}
        unit={unit}
        equipmentNames={names.equipment}
        metric={metric}
        onMetricChange={setMetric}
      />
    </AnalyticsSection>
  );
}

/** A7 Cardio. */
export function CardioSection({ facts, names }: SectionProps) {
  const [state, setState] = useSectionState("a7");
  const [open, setOpen] = useState(true);

  const rows = useMemo(
    () => cardioByPeriod(facts.filter((fact) => fact.exerciseType === "cardio"), state.grain),
    [facts, state.grain],
  );

  return (
    <AnalyticsSection
      title="Cardio"
      description="Duration and distance per period"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <CardioPanel rows={rows} view={state.view} exerciseNames={names.exercises} />
    </AnalyticsSection>
  );
}

/** A8 Body Weight Trend. */
export function BodyWeightSection({ filters, unit, bodyWeights }: SectionProps) {
  const [state, setState] = useSectionState("a8");
  const [open, setOpen] = useState(true);

  const points = useMemo(() => {
    if (!open) return [];
    const inRange = bodyWeights.filter((entry) => {
      const day = entry.measuredAt.slice(0, 10);
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
      return true;
    });
    return buildBodyWeightSeries(inRange);
  }, [open, bodyWeights, filters.from, filters.to]);

  return (
    <AnalyticsSection
      title="Body Weight Trend"
      description="Raw entries with a 7-day rolling average"
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <BodyWeightPanel points={points} view={state.view} unit={unit} />
    </AnalyticsSection>
  );
}

"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { AnalyticsSection } from "./AnalyticsSection";
import { useSectionState } from "../useSectionState";
import { cardioByPeriod, equipmentUsage, trainingLoad } from "../logic/aggregations-load";
import { buildBodyWeightSeries } from "../logic/body-weight";
import { flattenSets, NO_FACTS } from "../logic/flatten";
import { toAnalyticsFilters } from "../logic/section-filters";
import type { SectionProps } from "./sections-a";

/** See sections-a: chart panels (recharts) load on first expand, not upfront. */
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
export function TrainingLoadSection({ snapshot, options, unit, today }: SectionProps) {
  const [state, setState] = useSectionState("a5");
  const [open, setOpen] = useState(false);

  const facts = useMemo(
    () => (open ? flattenSets(snapshot, toAnalyticsFilters(state, today)) : NO_FACTS),
    [open, snapshot, state, today],
  );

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
      id="a5"
      code="A5"
      title="Training Load Trends"
      description="Workouts, volume and reps per period"
      filters={["date", "grain", "gym", "split", "muscle", "equipment"]}
      options={options}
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
export function EquipmentSection({ snapshot, options, names, unit, today }: SectionProps) {
  const [state, setState] = useSectionState("a6");
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<"sets" | "volume">("sets");

  const facts = useMemo(
    () => (open ? flattenSets(snapshot, toAnalyticsFilters(state, today)) : NO_FACTS),
    [open, snapshot, state, today],
  );
  const rows = useMemo(() => equipmentUsage(facts), [facts]);

  return (
    <AnalyticsSection
      id="a6"
      code="A6"
      title="Equipment Usage"
      description="How much work each piece of equipment carries"
      filters={["date", "gym"]}
      options={options}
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
export function CardioSection({ snapshot, options, names, today }: SectionProps) {
  const [state, setState] = useSectionState("a7");
  const [open, setOpen] = useState(false);

  const facts = useMemo(
    () =>
      open
        ? flattenSets(snapshot, toAnalyticsFilters(state, today)).filter(
            (fact) => fact.exerciseType === "cardio",
          )
        : NO_FACTS,
    [open, snapshot, state, today],
  );
  const rows = useMemo(() => cardioByPeriod(facts, state.grain), [facts, state.grain]);

  return (
    <AnalyticsSection
      id="a7"
      code="A7"
      title="Cardio"
      description="Duration and distance per period"
      filters={["date", "grain", "gym", "exercise"]}
      options={options}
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
export function BodyWeightSection({ options, unit, bodyWeights }: SectionProps) {
  const [state, setState] = useSectionState("a8");
  const [open, setOpen] = useState(false);

  // §7.8 A8: a date range only — body weight is not a training metric.
  const points = useMemo(() => {
    if (!open) return [];

    const inRange = bodyWeights.filter((entry) => {
      const day = entry.measuredAt.slice(0, 10);
      if (state.preset === "Custom") {
        if (state.from && day < state.from) return false;
        if (state.to && day > state.to) return false;
        return true;
      }
      return true;
    });
    return buildBodyWeightSeries(inRange);
  }, [open, bodyWeights, state.preset, state.from, state.to]);

  return (
    <AnalyticsSection
      id="a8"
      code="A8"
      title="Body Weight Trend"
      description="Raw entries with a 7-day rolling average"
      filters={["date"]}
      options={options}
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <BodyWeightPanel points={points} view={state.view} unit={unit} />
    </AnalyticsSection>
  );
}

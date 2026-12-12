"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { AnalyticsSection } from "./AnalyticsSection";
import { useSectionState } from "../useSectionState";
import { cardioByPeriod, equipmentUsage, trainingLoad } from "../logic/aggregations-load";
import {
  bodyWeightEntriesInRange,
  bodyWeightPointsInRange,
  buildBodyWeightSeries,
} from "../logic/body-weight";
import { flattenSets, NO_FACTS } from "../logic/flatten";
import { sectionRange, toAnalyticsFilters } from "../logic/section-filters";
import type { SectionProps } from "./sections-a";

/** See sections-a: chart panels (recharts) load on first expand, not upfront. */
const chartFallback = () => <Skeleton className="h-72 w-full" />;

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
      title="Training load trends"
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
      title="Equipment usage"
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

/** A8 Body Weight Trend. Open by default: it is the only dashboard on its tab. */
export function BodyWeightSection({ options, unit, bodyWeights, today }: SectionProps) {
  const [state, setState] = useSectionState("a8");
  const [open, setOpen] = useState(true);

  // §7.8 A8: a date range and the actual/average choice — body weight is not a
  // training metric, so no gym, split or set-type filter applies.
  const points = useMemo(() => {
    if (!open) return [];
    return bodyWeightPointsInRange(
      buildBodyWeightSeries(bodyWeights),
      sectionRange(state, today),
    );
  }, [open, bodyWeights, state, today]);

  // The table lists whole records, so it can edit or delete one.
  const entries = useMemo(
    () => (open ? bodyWeightEntriesInRange(bodyWeights, sectionRange(state, today)) : []),
    [open, bodyWeights, state, today],
  );

  return (
    <AnalyticsSection
      id="a8"
      title="Body weight trend"
      description="Actual weigh-ins or the 7-day rolling average"
      filters={["date"]}
      options={options}
      state={state}
      onStateChange={setState}
      open={open}
      onOpenChange={setOpen}
    >
      <BodyWeightPanel
        points={points}
        entries={entries}
        view={state.view}
        unit={unit}
        mode={state.bodyWeightMode}
        onModeChange={(bodyWeightMode) => setState({ bodyWeightMode })}
      />
    </AnalyticsSection>
  );
}

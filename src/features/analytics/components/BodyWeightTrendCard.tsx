"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Skeleton } from "@/components/ui/Skeleton";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";
import { DateRangeControl } from "./DateRangeControl";
import {
  BODY_WEIGHT_MODE_OPTIONS,
  bodyWeightPointsInRange,
  buildBodyWeightSeries,
  changeFromSevenDaysAgo,
  latestPoint,
} from "../logic/body-weight";
import { sectionRange } from "../logic/section-filters";
import { useSectionState } from "../useSectionState";

/** recharts stays out of the Overview's first-load JS, like every other chart. */
const BodyWeightTrendChart = dynamic(
  () => import("./dashboards/BodyWeightTrendChart").then((m) => m.BodyWeightTrendChart),
  { loading: () => <Skeleton className="h-[220px] w-full" /> },
);

/**
 * The Overview's body-weight trend card.
 *
 * It shares A8's saved filters (`useSectionState("a8")`), so the Body Weight tab
 * opens on the same period and mode the card was left in.
 */
export function BodyWeightTrendCard({
  bodyWeights,
  unit,
  today,
}: {
  bodyWeights: Array<{ measuredAt: string; weight: number }>;
  unit: WeightUnit;
  today: string;
}) {
  const [state, setState] = useSectionState("a8");
  const mode = state.bodyWeightMode;

  // Built from every entry, then sliced: the first point in range keeps its
  // full 7-day window (see `bodyWeightPointsInRange`).
  const series = useMemo(() => buildBodyWeightSeries(bodyWeights), [bodyWeights]);
  const points = useMemo(
    () => bodyWeightPointsInRange(series, sectionRange(state, today)),
    [series, state, today],
  );

  const latest = latestPoint(points);
  const change = latest
    ? changeFromSevenDaysAgo(series, latest.day, mode === "average" ? "average" : "weight")
    : null;
  const shown = latest ? (mode === "average" ? latest.average : latest.weight) : null;

  return (
    <section
      aria-labelledby="overview-body-weight"
      className="card-edge rounded-card border border-hairline bg-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="overview-body-weight" className="font-display text-lg font-bold">
            Body Weight
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {mode === "average" ? "7-day rolling average" : "Every weigh-in, one point per day"}
          </p>
        </div>
        {shown !== null && (
          <div className="text-right">
            <p className="tnum font-display text-xl font-bold leading-none">
              {formatWeight(shown, unit)}{" "}
              <span className="text-xs font-normal text-muted">{unit}</span>
            </p>
            {change !== null && (
              <p className="tnum mt-1 font-mono text-xs text-muted">
                {change > 0 ? "+" : ""}
                {formatWeight(change, unit)} {unit} vs 7d ago
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 space-y-3">
        <SegmentedControl
          options={BODY_WEIGHT_MODE_OPTIONS}
          selected={mode}
          onSelect={(bodyWeightMode) => setState({ bodyWeightMode })}
        />
        <DateRangeControl state={state} onChange={setState} />
      </div>

      <div className="mt-3">
        <BodyWeightTrendChart points={points} mode={mode} unit={unit} height={220} />
      </div>
    </section>
  );
}

"use client";

import { Dumbbell, Flame, Scale } from "lucide-react";
import { Card, CardContent, MetricLabel, MetricValue } from "@/components/ui/Card";
import { Sparkline } from "@/components/ui/Sparkline";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";

/**
 * §7.1 metric tiles: Streak, Workouts this month, and Body Weight.
 *
 * The Body Weight tile is tappable and opens the quick "Log weight" sheet, so it
 * is a button rather than a card.
 */
export function MetricTiles({
  streak,
  workoutsThisMonth,
  latestWeightLbs,
  changeFromSevenDaysAgo,
  sparklineValues,
  unit,
  onLogWeight,
}: {
  streak: number;
  workoutsThisMonth: number;
  latestWeightLbs?: number;
  changeFromSevenDaysAgo: number | null;
  sparklineValues: number[];
  unit: WeightUnit;
  onLogWeight: () => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Card>
        <CardContent className="pt-4">
          <MetricLabel className="flex items-center gap-1">
            <Flame aria-hidden className="h-3 w-3" />
            Streak
          </MetricLabel>
          <p className="mt-1 flex items-baseline gap-1">
            <MetricValue>{streak}</MetricValue>
            <span className="text-xs text-muted">{streak === 1 ? "day" : "days"}</span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <MetricLabel className="flex items-center gap-1">
            <Dumbbell aria-hidden className="h-3 w-3" />
            This month
          </MetricLabel>
          <p className="mt-1 flex items-baseline gap-1">
            <MetricValue>{workoutsThisMonth}</MetricValue>
            <span className="text-xs text-muted">
              {workoutsThisMonth === 1 ? "workout" : "workouts"}
            </span>
          </p>
        </CardContent>
      </Card>

      <button
        type="button"
        onClick={onLogWeight}
        className="card-edge rounded-card border border-hairline bg-card p-4 text-left hover:border-accent"
      >
        <MetricLabel className="flex items-center gap-1">
          <Scale aria-hidden className="h-3 w-3" />
          Body weight
        </MetricLabel>
        <p className="mt-1 flex items-baseline gap-1">
          <MetricValue>
            {latestWeightLbs === undefined ? "—" : formatWeight(latestWeightLbs, unit)}
          </MetricValue>
          <span className="text-xs text-muted">
            {latestWeightLbs === undefined ? "tap to log" : unit}
          </span>
        </p>

        <div className="mt-2 flex items-center justify-between gap-2">
          {changeFromSevenDaysAgo === null ? (
            <span className="text-xs text-muted">No 7-day comparison yet</span>
          ) : (
            <span
              className={
                changeFromSevenDaysAgo < 0
                  ? "tnum font-mono text-xs text-success"
                  : "tnum font-mono text-xs text-muted"
              }
            >
              {changeFromSevenDaysAgo > 0 ? "+" : ""}
              {formatWeight(changeFromSevenDaysAgo, unit)} {unit} vs 7d ago
            </span>
          )}
          <Sparkline
            values={sparklineValues}
            label={`Body weight trend over ${sparklineValues.length} entries`}
          />
        </div>
      </button>
    </div>
  );
}

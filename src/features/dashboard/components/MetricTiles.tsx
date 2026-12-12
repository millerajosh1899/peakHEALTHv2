"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, MetricLabel, MetricValue } from "@/components/ui/Card";
import { cn } from "@/lib/cn";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeight } from "@/lib/units";

/**
 * §7.1 metric tiles: Streak, Workouts this month, and Body Weight.
 *
 * v5: three numbers, no icons and no sparkline. Each tile says what its figure
 * counts and, when there is something to compare, what it changed against.
 *
 * The Body Weight tile is tappable and opens the quick "Log weight" sheet, so it
 * is a button rather than a card.
 */
export function MetricTiles({
  streak,
  workoutsThisMonth,
  latestWeightLbs,
  changeFromSevenDaysAgo,
  unit,
  onLogWeight,
}: {
  streak: number;
  workoutsThisMonth: number;
  latestWeightLbs?: number;
  changeFromSevenDaysAgo: number | null;
  unit: WeightUnit;
  onLogWeight: () => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Card>
        <CardContent className="pt-5">
          <MetricLabel>Streak</MetricLabel>
          <p className="mt-2 flex items-baseline gap-1.5">
            <MetricValue>{streak}</MetricValue>
            <span className="text-xs text-muted">{streak === 1 ? "day" : "days"}</span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          <MetricLabel>Workouts</MetricLabel>
          <p className="mt-2 flex items-baseline gap-1.5">
            <MetricValue>{workoutsThisMonth}</MetricValue>
            <span className="text-xs text-muted">this month</span>
          </p>
        </CardContent>
      </Card>

      <button
        type="button"
        onClick={onLogWeight}
        className="card-edge rounded-card border border-hairline bg-card px-5 pb-5 pt-5 text-left transition-colors duration-[120ms] ease-out-soft hover:border-accent/40"
      >
        <MetricLabel>Body weight</MetricLabel>
        <p className="mt-2 flex items-baseline gap-1.5">
          {latestWeightLbs === undefined ? (
            <span className="tnum text-2xl font-medium leading-none text-muted">—</span>
          ) : (
            <MetricValue>{formatWeight(latestWeightLbs, unit)}</MetricValue>
          )}
          <span className="text-xs text-muted">
            {latestWeightLbs === undefined ? "log a weight" : unit}
          </span>
        </p>
        <p className="mt-1.5 flex items-center gap-1 text-xs">
          {changeFromSevenDaysAgo === null ? (
            <span className="text-muted">No 7-day comparison yet</span>
          ) : (
            <span
              className={cn(
                "tnum inline-flex items-center gap-1 font-mono",
                changeFromSevenDaysAgo < 0
                  ? "text-success"
                  : changeFromSevenDaysAgo > 0
                    ? "text-danger"
                    : "text-muted",
              )}
            >
              {changeFromSevenDaysAgo < 0 ? (
                <ArrowDownRight aria-hidden className="h-3.5 w-3.5" />
              ) : changeFromSevenDaysAgo > 0 ? (
                <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
              ) : null}
              {changeFromSevenDaysAgo > 0 ? "+" : ""}
              {formatWeight(changeFromSevenDaysAgo, unit)} {unit} vs 7 days ago
            </span>
          )}
        </p>
      </button>
    </div>
  );
}

"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/ui/ChartFrame";
import type { WeightUnit } from "@/lib/db-types";
import { formatDateShort } from "@/lib/dates";
import { formatWeight } from "@/lib/units";
import type { BodyWeightMode, BodyWeightPoint } from "../../logic/body-weight";
import { CHART_AXIS, CHART_GRID, CHART_TOOLTIP_STYLE } from "../chartTheme";

/**
 * The A8 line itself, drawn for one mode at a time.
 *
 * v5: the line is one steel grey, and the latest reading is the single accent
 * point on the screen. A weigh-in gap still shows, because the line breaks at a
 * missing day instead of pretending to know.
 */
export function BodyWeightTrendChart({
  points,
  mode,
  unit,
  height = 300,
}: {
  points: BodyWeightPoint[];
  mode: BodyWeightMode;
  unit: WeightUnit;
  height?: number;
}) {
  const isAverage = mode === "average";
  const dataKey = isAverage ? "average" : "weight";
  const seriesLabel = isAverage ? "7-day average" : "Weight";
  const lastIndex = points.length - 1;

  return (
    <ChartFrame
      height={height}
      isEmpty={points.length === 0}
      emptyTitle="No body weight entries"
      emptyDescription="Log your weight from the dashboard to start this trend"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 12, right: 16, bottom: 4, left: -8 }}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis
            dataKey="day"
            tickFormatter={(value: string) => formatDateShort(value)}
            minTickGap={28}
            {...CHART_AXIS}
          />
          <YAxis
            width={44}
            // A body-weight axis should not start at zero; it hides the trend.
            domain={["dataMin - 2", "dataMax + 2"]}
            {...CHART_AXIS}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            cursor={{ stroke: "var(--hairline)" }}
            labelFormatter={(value) => formatDateShort(String(value))}
            formatter={(value) => [`${formatWeight(Number(value), unit)} ${unit}`, seriesLabel]}
          />
          <Line
            type="monotone"
            dataKey={dataKey}
            name={dataKey}
            stroke="var(--muted)"
            strokeWidth={1.5}
            dot={(props: { cx?: number; cy?: number; index?: number }) => {
              // Only the latest reading takes the accent.
              const { cx, cy, index } = props;
              if (index !== lastIndex || cx === undefined || cy === undefined) {
                return <g key={`dot-${index}`} />;
              }
              return (
                <circle
                  key={`dot-${index}`}
                  cx={cx}
                  cy={cy}
                  r={3.5}
                  fill="var(--accent)"
                  stroke="var(--card)"
                  strokeWidth={1.5}
                />
              );
            }}
            activeDot={{ r: 3.5, fill: "var(--accent)", stroke: "var(--card)" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

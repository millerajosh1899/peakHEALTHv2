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

/**
 * The A8 line itself, drawn for one mode at a time.
 *
 * The chart is separate from the panel so the Overview card can draw the same
 * line at a shorter height, and so both keep recharts out of the first-load JS
 * (each parent imports this module with `next/dynamic`).
 */
export function BodyWeightTrendChart({
  points,
  mode,
  unit,
  height = 260,
}: {
  points: BodyWeightPoint[];
  mode: BodyWeightMode;
  unit: WeightUnit;
  height?: number;
}) {
  const isAverage = mode === "average";
  const dataKey = isAverage ? "average" : "weight";
  const seriesLabel = isAverage ? "7-day average" : "Weight";

  return (
    <ChartFrame
      height={height}
      isEmpty={points.length === 0}
      emptyTitle="No body weight entries"
      emptyDescription="Log your weight from the dashboard to start this trend."
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid stroke="var(--hairline)" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={(value: string) => formatDateShort(value)}
            stroke="var(--muted)"
            fontSize={11}
            minTickGap={24}
          />
          <YAxis
            stroke="var(--muted)"
            fontSize={11}
            width={48}
            // A body-weight axis should not start at zero; it hides the trend.
            domain={["dataMin - 2", "dataMax + 2"]}
          />
          <Tooltip
            contentStyle={{
              background: "var(--card)",
              border: "1px solid var(--hairline)",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelFormatter={(value) => formatDateShort(String(value))}
            formatter={(value) => [`${formatWeight(Number(value), unit)} ${unit}`, seriesLabel]}
          />
          <Line
            type="monotone"
            dataKey={dataKey}
            name={dataKey}
            stroke="var(--chart-1)"
            strokeWidth={isAverage ? 2 : 1.5}
            // Weigh-ins keep their dots so a gap is visible; the average is a line.
            dot={isAverage ? false : { r: 2.5, fill: "var(--chart-1)" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

import { cn } from "@/lib/cn";
import { muscleColor } from "@/lib/theme";

export interface DistributionSlice {
  muscleGroupId: string;
  name: string;
  percent: number;
}

/**
 * §7.7 the segmented "ledger bar": each muscle group takes a step of the grey
 * ramp, and the largest group takes the accent, so the bar says what the
 * session was mostly about instead of showing eight colours.
 */
export function MuscleDistributionBar({
  slices,
  className,
}: {
  slices: DistributionSlice[];
  className?: string;
}) {
  const label = slices.map((slice) => `${slice.name} ${slice.percent.toFixed(0)}%`).join(", ");
  const leading = slices.reduce<DistributionSlice | null>(
    (top, slice) => (top && top.percent >= slice.percent ? top : slice),
    null,
  );

  return (
    <div
      role="img"
      aria-label={`Muscle distribution: ${label}`}
      className={cn("flex h-1.5 w-full overflow-hidden rounded-tag bg-raised", className)}
    >
      {slices.map((slice) => (
        <span
          key={slice.muscleGroupId}
          style={{
            width: `${slice.percent}%`,
            backgroundColor:
              slice.muscleGroupId === leading?.muscleGroupId
                ? "var(--accent)"
                : muscleColor(slice.name),
          }}
        />
      ))}
    </div>
  );
}

import { cn } from "@/lib/cn";
import { muscleColor } from "@/lib/theme";

export interface DistributionSlice {
  muscleGroupId: string;
  name: string;
  percent: number;
}

/**
 * §7.7 the segmented "ledger bar": each muscle group is colored deterministically
 * from its name, so the same group reads the same color everywhere.
 */
export function MuscleDistributionBar({
  slices,
  className,
}: {
  slices: DistributionSlice[];
  className?: string;
}) {
  const label = slices.map((slice) => `${slice.name} ${slice.percent.toFixed(0)}%`).join(", ");

  return (
    <div
      role="img"
      aria-label={`Muscle distribution: ${label}`}
      className={cn("flex h-1.5 w-full overflow-hidden rounded-full bg-raised", className)}
    >
      {slices.map((slice) => (
        <span
          key={slice.muscleGroupId}
          style={{ width: `${slice.percent}%`, backgroundColor: muscleColor(slice.name) }}
        />
      ))}
    </div>
  );
}

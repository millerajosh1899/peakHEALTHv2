import { cn } from "@/lib/cn";

/**
 * A tiny inline sparkline (§7.1 body weight tile).
 *
 * Deliberately not `recharts`: a sparkline is 40 lines of SVG and pulling a chart
 * library into the dashboard's first paint would hurt cold start (§13).
 */
export function Sparkline({
  values,
  width = 96,
  height = 28,
  className,
  label,
}: {
  values: number[];
  width?: number;
  height?: number;
  className?: string;
  /** Accessible description; the sparkline itself is decorative. */
  label: string;
}) {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  // Guard against a flat series, which would divide by zero.
  const span = max - min || 1;

  const stepX = width / (values.length - 1);
  const points = values.map((value, index) => {
    const x = index * stepX;
    // SVG y grows downward, so invert.
    const y = height - ((value - min) / span) * height;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cn("overflow-visible", className)}
    >
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

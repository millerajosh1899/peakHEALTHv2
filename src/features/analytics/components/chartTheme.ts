import type { CSSProperties } from "react";

/**
 * One place for chart chrome, so every dashboard sits on the same quiet grid and
 * speaks in the same 11px muted labels.
 *
 * v5: no hues, no glows, no uppercase ticks. A chart's colour comes from the
 * accent (the thing that matters) and the grey ramp (everything else).
 */
export const CHART_TOOLTIP_STYLE: CSSProperties = {
  background: "var(--card)",
  border: "1px solid var(--hairline)",
  borderRadius: 10,
  fontSize: 12,
  color: "var(--fg)",
  padding: "8px 10px",
};

/** Shared axis chrome: no axis line, no tick marks, muted 11px labels. */
export const CHART_AXIS = {
  stroke: "var(--muted)",
  tick: { fill: "var(--muted)", fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

/** Horizontal grid only, on the hairline. */
export const CHART_GRID = {
  stroke: "var(--hairline)",
  vertical: false,
} as const;

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localDayKey, nowIso, parseDayKey, subtractDays } from "@/lib/dates";
import { BodyWeightTrendCard } from "./BodyWeightTrendCard";

// recharts needs a measured box, which jsdom does not have. The chart's inputs
// are what this file checks; the drawing itself is covered by the build.
vi.mock("./dashboards/BodyWeightTrendChart", () => ({
  BodyWeightTrendChart: ({ mode, points }: { mode: string; points: unknown[] }) => (
    <div data-testid="chart" data-mode={mode} data-points={String(points.length)} />
  ),
}));

const today = localDayKey(nowIso());

/** Noon local, `days` before `today`, as an ISO string. */
function daysAgo(days: number): string {
  const date = parseDayKey(localDayKey(subtractDays(parseDayKey(today), days)));
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
}

const entries = [
  { measuredAt: daysAgo(3), weight: 185 },
  { measuredAt: daysAgo(0), weight: 183 },
];

const storageKey = "peakhealth.analytics.a8";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("the Overview body-weight trend card", () => {
  it("draws the weigh-ins, then the 7-day average when asked", async () => {
    render(<BodyWeightTrendCard bodyWeights={entries} unit="lbs" today={today} />);

    const chart = await screen.findByTestId("chart");
    expect(chart.dataset.mode).toBe("actual");
    expect(chart.dataset.points).toBe("2");
    // The latest weigh-in, not the average of it and the earlier entry.
    expect(screen.getByRole("region", { name: "Body Weight" }).textContent).toContain("183");

    fireEvent.click(screen.getByRole("button", { name: "7-day average" }));

    await waitFor(() => expect(screen.getByTestId("chart").dataset.mode).toBe("average"));
    // (185 + 183) / 2
    expect(screen.getByRole("region", { name: "Body Weight" }).textContent).toContain("184");
  });

  it("saves the chosen mode for the Body Weight tab", async () => {
    render(<BodyWeightTrendCard bodyWeights={entries} unit="lbs" today={today} />);

    fireEvent.click(await screen.findByRole("button", { name: "7-day average" }));

    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? "{}");
      expect(stored.bodyWeightMode).toBe("average");
    });
  });

  it("leaves out entries outside the chosen period", async () => {
    render(
      <BodyWeightTrendCard
        bodyWeights={[...entries, { measuredAt: daysAgo(3 * 365), weight: 200 }]}
        unit="lbs"
        today={today}
      />,
    );

    // The default preset is 12W, so the three-year-old entry is not drawn.
    expect((await screen.findByTestId("chart")).dataset.points).toBe("2");
  });

  it("passes no points when the period has no entries", async () => {
    render(
      <BodyWeightTrendCard
        bodyWeights={[{ measuredAt: daysAgo(3 * 365), weight: 200 }]}
        unit="lbs"
        today={today}
      />,
    );

    expect((await screen.findByTestId("chart")).dataset.points).toBe("0");
  });
});

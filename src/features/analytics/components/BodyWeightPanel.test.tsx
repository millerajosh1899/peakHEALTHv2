import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLiveQuery } from "dexie-react-hooks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { logBodyWeight } from "@/features/bodyweight/repo";
import type { BodyWeightPoint, WeightEntry } from "../logic/body-weight";
import { buildBodyWeightSeries } from "../logic/body-weight";
import { loadAnalyticsData } from "../repo";
import { BodyWeightPanel } from "./dashboards/BodyWeightPanel";

/** Noon local, so the day key and the short date never drift. */
function noon(month: number, day: number): string {
  return new Date(2026, month - 1, day, 12, 0, 0).toISOString();
}

const ENTRIES: WeightEntry[] = [
  { id: "w-1", measuredAt: noon(3, 4), weight: 181 },
  { id: "w-2", measuredAt: noon(3, 6), weight: 180 },
];

const POINTS: BodyWeightPoint[] = ENTRIES.map((entry, index) => ({
  day: `2026-03-0${index * 2 + 4}`,
  weight: entry.weight,
  average: entry.weight,
  entries: 1,
}));

function renderPanel() {
  return render(
    <ToastProvider>
      <BodyWeightPanel
        points={POINTS}
        entries={ENTRIES}
        view="table"
        unit="lbs"
        mode="actual"
        onModeChange={() => undefined}
      />
    </ToastProvider>,
  );
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
});

/**
 * The real read path: one live query of the database, as `AnalyticsContent` does
 * it, so a delete is proved to reach the table and not only the repo.
 */
function LivePanel() {
  const data = useLiveQuery(() => loadAnalyticsData(), []);
  if (!data) return null;
  return (
    <BodyWeightPanel
      points={buildBodyWeightSeries(data.bodyWeights)}
      entries={data.bodyWeights}
      view="table"
      unit="lbs"
      mode="actual"
      onModeChange={() => undefined}
    />
  );
}

afterEach(cleanup);

describe("the body weight table", () => {
  it("lists the weigh-ins newest first", () => {
    renderPanel();

    const dates = screen.getAllByText(/Mar \d+/).map((node) => node.textContent);
    expect(dates[0]).toContain("Mar 6");
    expect(dates[1]).toContain("Mar 4");
  });

  it("opens the edit sheet for a record", () => {
    renderPanel();

    // `DataTable` renders the table and the mobile cards, so each row has two
    // buttons for the same action.
    fireEvent.click(
      screen.getAllByRole("button", { name: "Edit weigh-in on Fri, Mar 6" })[0],
    );

    expect(screen.getByText("Edit weigh-in")).toBeTruthy();
    expect((screen.getByLabelText("Weight (lbs)") as HTMLInputElement).value).toBe("180");
  });

  it("asks before it deletes a record", () => {
    renderPanel();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Delete weigh-in on Fri, Mar 6" })[0],
    );

    expect(screen.getByText("Delete this weigh-in?")).toBeTruthy();
  });

  it("removes the record once the delete is confirmed", async () => {
    await logBodyWeight(181, noon(3, 6));
    render(
      <ToastProvider>
        <LivePanel />
      </ToastProvider>,
    );

    fireEvent.click(
      (await screen.findAllByRole("button", { name: /Delete weigh-in/ }))[0],
    );
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

    // Gone from the table, gone from the store, and the toast says so.
    await waitFor(() => expect(screen.queryByText(/181/)).toBeNull());
    expect(await db.body_weights.where("deleted").equals(0).count()).toBe(0);
    expect(screen.getByText("Weigh-in deleted")).toBeTruthy();
  });
});

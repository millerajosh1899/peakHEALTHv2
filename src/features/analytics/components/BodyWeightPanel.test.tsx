import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import type { BodyWeightPoint, WeightEntry } from "../logic/body-weight";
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
});

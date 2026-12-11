import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlateConfig, SetType, WorkoutSet } from "@/lib/db-types";
import { SetRow } from "./SetRow";

const SET_TYPE = { id: "type-1", name: "Working" } as SetType;
const SET = {
  id: "set-1",
  set_type_id: "type-1",
  reps: 8,
  weight: 135,
  completed: false,
  plate_config: null,
  target_reps_min: null,
} as WorkoutSet;
const PLATE_CONFIG: PlateConfig = { bar: 45, mode: "per_side", plates: {} };

function renderRow() {
  const onDelete = vi.fn();
  render(
    <SetRow
      index={0}
      set={SET}
      setTypes={[SET_TYPE]}
      unit="lbs"
      plateCalcEnabled={false}
      plateConfig={PLATE_CONFIG}
      onUpdate={vi.fn()}
      onToggleComplete={vi.fn()}
      onDelete={onDelete}
      onOpenPlateCalculator={vi.fn()}
    />,
  );
  return onDelete;
}

afterEach(cleanup);

describe("deleting a set", () => {
  it("asks first and deletes on confirm", () => {
    const onDelete = renderRow();

    fireEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText("Delete set 1?")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete set" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("keeps the set when the athlete cancels", () => {
    const onDelete = renderRow();

    fireEvent.click(screen.getByRole("button", { name: "Delete set 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onDelete).not.toHaveBeenCalled();
  });
});

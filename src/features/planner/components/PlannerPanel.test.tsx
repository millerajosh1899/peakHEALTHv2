import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import type { Exercise } from "@/lib/db-types";
import type { Plan } from "@/lib/sync/apiTypes";
import { ApiError, type ServerClient } from "@/lib/sync/serverClient";
import { resetAiActivityForTests } from "@/lib/aiBusy";
import { COACH_BUSY_NOTICE } from "../logic/errors";
import { PlannerPanel } from "./PlannerPanel";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const PLAN: Plan = {
  id: "plan-1",
  createdAt: "2026-12-09T08:00:00.000Z",
  source: "engine",
  title: "Push day",
  focusSummary: "Chest and triceps",
  rationale: "Bench is moving.",
  nextStep: "Add 5 lbs next week.",
  estimatedMinutes: 44,
  request: { minutes: 45, focus: "auto", energy: "normal", avoid: [] },
  blocks: [
    {
      kind: "single",
      restSeconds: 120,
      estimatedMinutes: 25,
      exercises: [
        {
          exerciseId: "ex-bench",
          exerciseName: "Bench Press",
          role: "primary",
          sets: 3,
          repMin: 8,
          repMax: 10,
          weight: 135,
          weightUnit: "lb",
          loadSource: "progression",
          loadReason: "Up from 130.",
          why: "Main lift.",
          lastPerformance: { date: "2026-12-02", summary: "130 × 8" },
          e1rmEstimate: 171,
        },
      ],
    },
  ],
};

function fakeClient(overrides: Partial<ServerClient> = {}): ServerClient {
  return {
    baseUrl: "https://server.test",
    health: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(async () => ({ id: "user-1", username: "josh", displayName: "Josh" })),
    push: vi.fn(),
    pull: vi.fn(),
    uploadAvatar: vi.fn(),
    getAvatar: vi.fn(),
    deleteAvatar: vi.fn(),
    askCoach: vi.fn(),
    coachMessages: vi.fn(async () => []),
    aiStatus: vi.fn(async () => ({ busy: false, activeKind: null, startedAt: null })),
    createPlan: vi.fn(async () => ({ plan: PLAN, warnings: ["Only 4 sets logged this month."] })),
    planLoad: vi.fn(async () => []),
    plans: vi.fn(async () => []),
    plan: vi.fn(),
    setPlanStatus: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as ServerClient;
}

function renderPanel(client: ServerClient) {
  return render(
    <ToastProvider>
      <PlannerPanel connected url="https://server.test" createClient={() => client} />
    </ToastProvider>,
  );
}

async function buildPlan(client: ServerClient) {
  renderPanel(client);
  fireEvent.click(await screen.findByRole("button", { name: /Build plan/ }));
}

async function seedExercise(name: string, muscleGroupId: string | null): Promise<Exercise> {
  const timestamp = new Date().toISOString();
  const row: Exercise = {
    id: `ex-${name.toLowerCase().replace(/\s+/g, "-")}`,
    user_id: "local",
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    deleted: 0,
    name,
    type: "weight",
    equipment_id: null,
    muscle_group_ids: muscleGroupId ? [muscleGroupId] : [],
    notes: "",
    plate_calc_enabled: true,
    bar_weight: 45,
    plate_mode: "per_side",
  };
  await db.exercises.put(row);
  return row;
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetAiActivityForTests();
  pushMock.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("network disabled in tests");
    }),
  );
});

afterEach(() => {
  cleanup();
  // The offline test shadows `navigator.onLine`; jsdom's default is online.
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("building a plan", () => {
  it("sends the form's request and shows the API's numbers", async () => {
    const client = fakeClient();
    await buildPlan(client);

    expect(await screen.findByText("Push day")).toBeTruthy();
    expect(screen.getByText(/44 of 45 min/)).toBeTruthy();
    expect(screen.getByText("Bench Press")).toBeTruthy();
    expect(screen.getByText(/3 × 8–10/)).toBeTruthy();
    expect(screen.getAllByText(/135 lbs/).length).toBeGreaterThan(0);
    expect(screen.getByText("From history")).toBeTruthy();
    expect(screen.getByText("Only 4 sets logged this month.")).toBeTruthy();
    expect(client.createPlan).toHaveBeenCalledWith({
      minutes: 45,
      focus: "auto",
      energy: "normal",
      avoid: [],
    });
  });

  it("shows the server's own message when it has too little history", async () => {
    const client = fakeClient({
      createPlan: vi.fn(async () => {
        throw new ApiError("not_enough_data", {
          status: 422,
          code: "not_enough_data",
          message: "Log at least 3 workouts.",
        });
      }),
    });
    await buildPlan(client);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Log at least 3 workouts.");
  });

  it("adopts a 409 from the Coach and blocks Build with a notice", async () => {
    const client = fakeClient({
      createPlan: vi.fn(async () => {
        throw new ApiError("ai_busy", { status: 409, code: "ai_busy", activeKind: "coach" });
      }),
      // The status poll must keep reporting the Coach as busy: it is polling
      // precisely because the server said so.
      aiStatus: vi.fn(async () => ({
        busy: true,
        activeKind: "coach" as const,
        startedAt: new Date().toISOString(),
      })),
    });
    await buildPlan(client);

    expect(await screen.findByText(COACH_BUSY_NOTICE)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Build plan/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("disables Build while the device is offline", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "onLine");
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });

    renderPanel(fakeClient());

    const build = (await screen.findByRole("button", { name: /Build plan/ })) as HTMLButtonElement;
    expect(build.disabled).toBe(true);
    expect(
      screen.getByText("Planning needs a connection. You can still start a workout manually."),
    ).toBeTruthy();

    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => original,
    });
  });
});

describe("editing the preview", () => {
  it("removes an exercise", async () => {
    await buildPlan(fakeClient());

    fireEvent.click(await screen.findByRole("button", { name: "Remove Bench Press" }));
    // The removal is confirmed first.
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));

    await waitFor(() => expect(screen.queryByText("Bench Press")).toBeNull());
  });

  it("falls back to Pick weight when the swap has no numbers", async () => {
    const chest = await db.muscle_groups.toCollection().first();
    await seedExercise("Bench Press", chest?.id ?? null);
    await seedExercise("Incline Press", chest?.id ?? null);

    const client = fakeClient({
      planLoad: vi.fn(async () => {
        throw new ApiError("server", { status: 503 });
      }),
    });
    await buildPlan(client);

    fireEvent.click(await screen.findByRole("button", { name: "Swap Bench Press" }));
    fireEvent.click(await screen.findByRole("button", { name: /Incline Press/ }));

    expect((await screen.findAllByText(/Pick weight/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("Bench Press")).toBeNull();
  });
});

describe("starting the workout", () => {
  it("creates an uncompleted planned workout and reports it started", async () => {
    const client = fakeClient();
    await buildPlan(client);

    fireEvent.click(await screen.findByRole("button", { name: "Start workout" }));

    await waitFor(async () => {
      const rows = await db.workouts.toArray();
      expect(rows.some((row) => row.plan_id === "plan-1")).toBe(true);
    });

    const workout = (await db.workouts.toArray()).find((row) => row.plan_id === "plan-1");
    expect(workout?.status).toBe("active");

    const links = await db.workout_exercises
      .where("workout_id")
      .equals(workout?.id ?? "")
      .toArray();
    const sets = await db.sets
      .where("workout_exercise_id")
      .anyOf(links.map((link) => link.id))
      .toArray();
    expect(sets).toHaveLength(3);
    expect(sets[0]).toMatchObject({
      weight: 135,
      reps: 8,
      completed: false,
      target_reps_min: 8,
      target_reps_max: 10,
    });

    expect(client.setPlanStatus).toHaveBeenCalledWith("plan-1", {
      status: "started",
      workout_id: workout?.id,
    });
    expect(pushMock).toHaveBeenCalledWith("/workout/live/");
  });
});

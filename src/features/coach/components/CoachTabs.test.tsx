import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { setAuthToken, setAuthUser, setServerUrl } from "@/lib/meta";
import type { ServerUser } from "@/lib/sync/apiTypes";
import { setStorageMode } from "@/lib/sync/outbox";
import type { ServerClient } from "@/lib/sync/serverClient";
import { PLANNER_BUSY_NOTICE } from "@/features/planner";
import { beginAiActivity, resetAiActivityForTests } from "@/lib/aiBusy";
import { CoachScreen } from "./CoachScreen";

/**
 * P4.1/P4.0: the Coach tab's two sub-tabs and the shared AI lock between them.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const USER: ServerUser = { id: "user-1", username: "josh", displayName: "Josh" };
const WELCOME = "What should we work on?";

function fakeClient(features?: { planner?: boolean }): ServerClient {
  return {
    baseUrl: "https://server.test",
    health: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(async () => ({ ...USER, ...(features ? { features } : {}) })),
    push: vi.fn(),
    pull: vi.fn(),
    uploadAvatar: vi.fn(),
    getAvatar: vi.fn(),
    deleteAvatar: vi.fn(),
    askCoach: vi.fn(),
    coachMessages: vi.fn(async () => []),
    aiStatus: vi.fn(async () => ({ busy: false, activeKind: null, startedAt: null })),
    createPlan: vi.fn(),
    planLoad: vi.fn(async () => []),
    plans: vi.fn(async () => []),
    plan: vi.fn(),
    setPlanStatus: vi.fn(async () => undefined),
  } as unknown as ServerClient;
}

async function connect() {
  await setServerUrl("https://server.test");
  await setAuthToken("token-1");
  await setAuthUser(USER);
  await setStorageMode("server");
}

function renderScreen(client: ServerClient) {
  return render(
    <ToastProvider>
      <CoachScreen
        createClient={() => client}
        syncNow={async () => undefined}
        syncWaitMs={20}
      />
    </ToastProvider>,
  );
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetAiActivityForTests();
  window.history.replaceState({}, "", "/coach/");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("network disabled in tests");
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState({}, "", "/coach/");
});

describe("the Coach sub-tabs", () => {
  it("hides the Planner sub-tab when features.planner is false", async () => {
    await connect();
    renderScreen(fakeClient({ planner: false }));

    await screen.findByText(WELCOME);
    expect(screen.queryByRole("button", { name: "Planner" })).toBeNull();
    expect(screen.getByRole("button", { name: "Coach" })).toBeTruthy();
  });

  it("shows the Planner sub-tab when the flag is missing or true", async () => {
    await connect();
    renderScreen(fakeClient());

    expect(await screen.findByRole("button", { name: "Planner" })).toBeTruthy();
  });

  it("opens the Planner from the /coach?tab=planner deep link", async () => {
    await connect();
    window.history.replaceState({}, "", "/coach/?tab=planner");
    renderScreen(fakeClient({ planner: true }));

    expect(await screen.findByRole("button", { name: /Build plan/ })).toBeTruthy();
    expect(screen.queryByText(WELCOME)).toBeNull();
  });

  it("remembers the last sub-tab for the session", async () => {
    await connect();
    renderScreen(fakeClient({ planner: true }));

    fireEvent.click(await screen.findByRole("button", { name: "Planner" }));
    expect(await screen.findByRole("button", { name: /Build plan/ })).toBeTruthy();
    expect(window.sessionStorage.getItem("peakhealth.coachTab")).toBe("planner");
  });

  it("blocks Coach while the Planner holds the AI lock", async () => {
    await connect();
    beginAiActivity("planner");
    renderScreen(fakeClient({ planner: true }));

    expect(await screen.findByText(PLANNER_BUSY_NOTICE)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

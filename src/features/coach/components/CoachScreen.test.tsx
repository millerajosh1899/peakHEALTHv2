import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { setAuthToken, setAuthUser, setServerUrl } from "@/lib/meta";
import type {
  CoachMessage,
  CoachRequest,
  CoachResponse,
  ServerUser,
} from "@/lib/sync/apiTypes";
import { setStorageMode } from "@/lib/sync/outbox";
import { ApiError, type ApiErrorKind, type ServerClient } from "@/lib/sync/serverClient";
import {
  NOT_CONNECTED_MESSAGE,
  STARTER_PROMPTS,
  THINKING_MESSAGE,
  buildHistory,
  type SessionTurn,
} from "../logic/conversation";
import { CoachScreen } from "./CoachScreen";

const USER: ServerUser = { id: "user-1", username: "josh", displayName: "Josh" };
const NOW = "2026-12-02T08:00:00.000Z";
const TODAY = new Date().toISOString();
const WELCOME = "What should we work on?";
const UNAVAILABLE =
  "Coach is unavailable right now (home server or AI service). Try again later.";

function fakeClient(overrides: Partial<ServerClient> = {}): ServerClient {
  return {
    baseUrl: "https://server.test",
    health: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
    push: vi.fn(),
    pull: vi.fn(),
    uploadAvatar: vi.fn(),
    getAvatar: vi.fn(),
    deleteAvatar: vi.fn(),
    askCoach: vi.fn(),
    coachMessages: vi.fn(async () => []),
    ...overrides,
  } as unknown as ServerClient;
}

function message(overrides: Partial<CoachMessage> = {}): CoachMessage {
  return {
    id: "m-1",
    kind: "question",
    question: "How is my squat?",
    answer: "Solid.",
    error: null,
    createdAt: NOW,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The real sign-in path, without a server: just the `meta` it would write. */
async function connect() {
  await setServerUrl("https://server.test");
  await setAuthToken("token-1");
  await setAuthUser(USER);
  await setStorageMode("server");
}

/** A stable factory, so the screen's fetch effect cannot loop. */
function renderScreen(
  client: ServerClient,
  options: { syncNow?: () => Promise<void>; syncWaitMs?: number } = {},
) {
  const createClient = () => client;
  return render(
    <CoachScreen
      createClient={createClient}
      syncNow={options.syncNow ?? (async () => undefined)}
      syncWaitMs={options.syncWaitMs}
    />,
  );
}

async function type(text: string) {
  const box = (await screen.findByLabelText("Question")) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: text } });
  return box;
}

async function openHistory() {
  await screen.findByRole("button", { name: /History/ });
  fireEvent.click(screen.getByRole("button", { name: /History/ }));
  return screen.findByRole("dialog", { name: "History" });
}

beforeEach(async () => {
  // Clear rather than close: a live query from the previous render is still
  // subscribed, and closing the database under it throws DatabaseClosedError.
  for (const name of ["profiles", "gyms", "meta", "outbox"] as const) {
    await db.table(name).clear();
  }
  // Nothing in this file may reach the network.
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
});

describe("the connect states", () => {
  it("asks for a server connection in local mode and never calls the server", async () => {
    const client = fakeClient();
    renderScreen(client);

    expect(await screen.findByText(NOT_CONNECTED_MESSAGE)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Data Management" })).toBeTruthy();
    expect(screen.queryByLabelText("Question")).toBeNull();
    expect(client.coachMessages).not.toHaveBeenCalled();
  });

  it("treats a saved address without a token as signed out", async () => {
    await setServerUrl("https://server.test");
    await setStorageMode("server");

    const client = fakeClient();
    renderScreen(client);

    expect(await screen.findByText(NOT_CONNECTED_MESSAGE)).toBeTruthy();
    expect(client.coachMessages).not.toHaveBeenCalled();
  });

  it("shows the connect state when the token is rejected (unauthorized)", async () => {
    await connect();
    const client = fakeClient({
      askCoach: vi.fn(async () => {
        throw new ApiError("unauthorized", { status: 401 });
      }),
    });
    renderScreen(client);

    await type("Am I signed in?");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText(NOT_CONNECTED_MESSAGE)).toBeTruthy();
    // Next renders the stored `/settings/` without its trailing slash here.
    expect(
      screen.getByRole("link", { name: "Data Management" }).getAttribute("href"),
    ).toMatch(/^\/settings\/?$/);
  });
});

describe("the active session", () => {
  it("opens on the welcome state and keeps the server's history out of the view", async () => {
    await connect();
    const client = fakeClient({
      coachMessages: vi.fn(async () => [
        message({ id: "q-1", question: "Old question", answer: "Old answer", createdAt: TODAY }),
      ]),
    });
    renderScreen(client);

    expect(await screen.findByText(WELCOME)).toBeTruthy();
    expect(screen.queryByText("Old question")).toBeNull();
    // The badge counts what the drawer holds, including the past question.
    expect(screen.getByRole("button", { name: /History/ }).textContent).toContain("1");
  });

  it("shows only this session's Q&As, oldest first", async () => {
    await connect();
    let asked = 0;
    const client = fakeClient({
      coachMessages: vi.fn(async () => [
        message({ id: "q-2", question: "Server second", answer: "B" }),
        message({ id: "q-1", question: "Server first", answer: "A" }),
      ]),
      askCoach: vi.fn(async () => {
        asked += 1;
        return { id: `m-${asked}`, answer: `Answer ${asked}.`, createdAt: TODAY };
      }),
    });
    renderScreen(client);

    const box = await screen.findByLabelText("Question");

    for (const index of [1, 2]) {
      fireEvent.change(box, { target: { value: `Question ${index}` } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      expect(await screen.findByText(`Answer ${index}.`)).toBeTruthy();
    }

    expect(screen.queryByText("Server first")).toBeNull();
    expect(screen.queryByText("Server second")).toBeNull();
    expect(
      screen.getAllByRole("listitem").map((item) => item.getAttribute("data-message")),
    ).toEqual(["m-1", "m-2"]);
  });

  it("clears the conversation back to the welcome state on New chat", async () => {
    await connect();
    const client = fakeClient({
      askCoach: vi.fn(async () => ({
        id: "m-9",
        answer: "Add 5 lbs.",
        createdAt: TODAY,
      })),
    });
    renderScreen(client);

    await type("Should I add weight?");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Add 5 lbs.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "New chat" }));

    expect(await screen.findByText(WELCOME)).toBeTruthy();
    expect(screen.queryByText("Add 5 lbs.")).toBeNull();
    expect(screen.queryByText("Should I add weight?")).toBeNull();

    // The cleared question is archived in History, not lost.
    const dialog = await openHistory();
    expect(within(dialog).getByText("Should I add weight?")).toBeTruthy();
  });

  it("sends a starter prompt when its chip is tapped", async () => {
    await connect();
    const askCoach = vi.fn(async () => ({
      id: "m-9",
      answer: "Volume is up 12%.",
      createdAt: TODAY,
    }));
    renderScreen(fakeClient({ askCoach }));

    await screen.findByText(WELCOME);
    fireEvent.click(screen.getByRole("button", { name: STARTER_PROMPTS[0] }));

    expect(await screen.findByText("Volume is up 12%.")).toBeTruthy();
    expect(askCoach).toHaveBeenCalledWith({
      question: STARTER_PROMPTS[0],
      history: [],
    });
  });
});

describe("the history drawer", () => {
  it("groups past conversations by date, drops server check-ins, and closes again", async () => {
    await connect();
    const client = fakeClient({
      coachMessages: vi.fn(async () => [
        message({ id: "q-1", question: "Old question", answer: "Old answer", createdAt: TODAY }),
        message({
          id: "d-1",
          kind: "daily",
          question: "Morning check-in",
          answer: "How did you sleep?",
          createdAt: TODAY,
        }),
      ]),
    });
    renderScreen(client);

    await screen.findByText(WELCOME);
    // The badge counts the one conversation, not the dropped check-in.
    expect(screen.getByRole("button", { name: /History/ }).textContent).toContain("1");
    const dialog = await openHistory();

    expect(within(dialog).getByText("Today")).toBeTruthy();
    expect(within(dialog).getByText("Old question")).toBeTruthy();
    // P0.5: a server check-in is not a conversation, so it never reaches the app.
    expect(within(dialog).queryByText("Morning check-in")).toBeNull();
    expect(within(dialog).queryByText("How did you sleep?")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close history" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("loads a history item into the main view and closes the drawer", async () => {
    await connect();
    const client = fakeClient({
      coachMessages: vi.fn(async () => [
        message({ id: "q-1", question: "Old question", answer: "Old answer", createdAt: TODAY }),
      ]),
    });
    renderScreen(client);

    await screen.findByText(WELCOME);
    const dialog = await openHistory();
    fireEvent.click(within(dialog).getByRole("button", { name: /Old question/ }));

    expect(await screen.findByText("Old answer")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(WELCOME)).toBeNull();
  });

  it("says so when there is nothing to show yet", async () => {
    await connect();
    renderScreen(fakeClient());

    await screen.findByText(WELCOME);
    const dialog = await openHistory();

    expect(within(dialog).getByText("No history yet")).toBeTruthy();
  });
});

describe("asking", () => {
  it("syncs first, sends the trimmed question and clears the box on success", async () => {
    await connect();
    const order: string[] = [];
    const syncNow = vi.fn(async () => {
      order.push("sync");
    });
    const askCoach = vi.fn(async () => {
      order.push("ask");
      return { id: "m-9", answer: "Add 5 lbs.", createdAt: TODAY };
    });
    renderScreen(fakeClient({ askCoach }), { syncNow });

    const box = await type("  Should I add weight?  ");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Add 5 lbs.")).toBeTruthy();
    expect(order).toEqual(["sync", "ask"]);
    expect(askCoach).toHaveBeenCalledWith({
      question: "Should I add weight?",
      history: [],
    });
    expect(box.value).toBe("");
  });

  it("empties the composer and shows the question in the thread straight away", async () => {
    await connect();
    const pending = deferred<{ id: string; answer: string; createdAt: string }>();
    renderScreen(fakeClient({ askCoach: vi.fn(() => pending.promise) }));

    const box = (await screen.findByLabelText("Question")) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Should I add weight?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    // Sent, not stuck in the box: the question is a message and the draft is gone.
    expect(box.value).toBe("");
    expect(screen.getByText("Should I add weight?")).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    // A second question cannot orphan the first.
    expect(
      (screen.getByRole("button", { name: "New chat" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    pending.resolve({ id: "m-9", answer: "Add 5 lbs.", createdAt: TODAY });
    expect(await screen.findByText("Add 5 lbs.")).toBeTruthy();
    // The pending copy is replaced by the stored turn, not duplicated.
    expect(screen.getAllByText("Should I add weight?")).toHaveLength(1);
    expect(
      (screen.getByRole("button", { name: "New chat" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("asks anyway when the pre-ask sync has not finished within the wait", async () => {
    await connect();
    const order: string[] = [];
    const syncNow = vi.fn(() => {
      order.push("sync");
      // A sync that never settles, like one stuck on a slow server.
      return new Promise<void>(() => {});
    });
    const askCoach = vi.fn(async () => {
      order.push("ask");
      return { id: "m-9", answer: "Still here.", createdAt: TODAY };
    });
    renderScreen(fakeClient({ askCoach }), { syncNow, syncWaitMs: 20 });

    await type("Are you there?");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(syncNow).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Still here.")).toBeTruthy();
    expect(order).toEqual(["sync", "ask"]);
  });

  it("disables Send while the box is empty or an answer is on its way", async () => {
    await connect();
    const pending = deferred<{ id: string; answer: string; createdAt: string }>();
    renderScreen(fakeClient({ askCoach: vi.fn(() => pending.promise) }));

    const box = (await screen.findByLabelText("Question")) as HTMLTextAreaElement;
    const send = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);

    fireEvent.change(box, { target: { value: "How is my squat?" } });
    expect(send.disabled).toBe(false);

    fireEvent.click(send);
    expect(send.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(THINKING_MESSAGE);

    pending.resolve({ id: "m-9", answer: "Solid.", createdAt: TODAY });
    expect(await screen.findByText("Solid.")).toBeTruthy();
    expect(send.disabled).toBe(true);
  });

  it("formats a coach answer as markdown with a copy button", async () => {
    await connect();
    const client = fakeClient({
      askCoach: vi.fn(async () => ({
        id: "m-9",
        answer: "**Solid.**\n\n- Add 5 lbs\n- Sleep more",
        createdAt: TODAY,
      })),
    });
    renderScreen(client);

    await type("Will you format this?");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const bold = await screen.findByText("Solid.");
    expect(bold.tagName).toBe("STRONG");
    // A bullet inside the answer's list, not the conversation's <ol>.
    expect(screen.getByText("Add 5 lbs").closest("ul")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy answer" })).toBeTruthy();
  });

  it("sends only the last three Q&As as history", async () => {
    await connect();
    // The generic gives `mock.calls` the request each question was sent with.
    let asked = 0;
    const askCoach = vi.fn<(request: CoachRequest) => Promise<CoachResponse>>(
      async () => {
        asked += 1;
        return { id: `m-${asked}`, answer: `Answer ${asked}.`, createdAt: TODAY };
      },
    );
    renderScreen(fakeClient({ askCoach }));

    const box = (await screen.findByLabelText("Question")) as HTMLTextAreaElement;

    for (const index of [1, 2, 3, 4]) {
      fireEvent.change(box, { target: { value: `Question ${index}` } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      expect(await screen.findByText(`Answer ${index}.`)).toBeTruthy();
      // The box clears on success, ready for the next question.
      expect(box.value).toBe("");
    }

    const last = askCoach.mock.calls[3][0];
    expect(last.question).toBe("Question 4");
    expect(last.history?.map((turn) => turn.role)).toEqual([
      "user",
      "coach",
      "user",
      "coach",
      "user",
      "coach",
    ]);
    expect(last.history?.[0].text).toBe("Question 1");
    expect(last.history?.[5].text).toBe("Answer 3.");
  });
});

describe("a failed ask", () => {
  const ERRORS: Array<[ApiErrorKind, string]> = [
    ["offline", "Coach needs an internet connection. Your workouts still save offline."],
    ["busy", "Still working on your last question."],
    ["daily_limit", "You've hit today's coach limit. Try again tomorrow."],
    ["coach_unavailable", UNAVAILABLE],
    ["coach_timeout", UNAVAILABLE],
    ["coach_failed", UNAVAILABLE],
    ["server", UNAVAILABLE],
    ["timeout", UNAVAILABLE],
  ];

  it.each(ERRORS)(
    "shows the %s message and keeps the typed question",
    async (kind, expected) => {
      await connect();
      const client = fakeClient({
        askCoach: vi.fn(async () => {
          throw new ApiError(kind);
        }),
      });
      renderScreen(client);

      const box = await type("How is my squat?");
      fireEvent.click(screen.getByRole("button", { name: "Send" }));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(expected);
      expect(box.value).toBe("How is my squat?");
      // Waiting is over, so the same question can be asked again.
      expect(
        (screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled,
      ).toBe(false);
    },
  );
});

describe("buildHistory", () => {
  const turn = (index: number): SessionTurn => ({
    question: `Question ${index}`,
    answer: `Answer ${index}`,
  });

  it("keeps the last three Q&As, mapped user then coach", () => {
    const history = buildHistory([turn(1), turn(2), turn(3), turn(4)]);

    expect(history).toHaveLength(6);
    expect(history[0]).toEqual({ role: "user", text: "Question 2" });
    expect(history[5]).toEqual({ role: "coach", text: "Answer 4" });
  });

  it("trims text to the contract's 2000-character limit", () => {
    const history = buildHistory([
      { question: "q".repeat(2500), answer: "a".repeat(2500) },
    ]);

    expect(history[0].text).toHaveLength(2000);
    expect(history[1].text).toHaveLength(2000);
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  THINKING_MESSAGE,
  buildHistory,
  type SessionTurn,
} from "../logic/conversation";
import { CoachScreen } from "./CoachScreen";

const USER: ServerUser = { id: "user-1", username: "josh", displayName: "Josh" };
const NOW = "2026-12-02T08:00:00.000Z";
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
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByText(NOT_CONNECTED_MESSAGE)).toBeTruthy();
    // Next renders the stored `/settings/` without its trailing slash here.
    expect(
      screen.getByRole("link", { name: "Data Management" }).getAttribute("href"),
    ).toMatch(/^\/settings\/?$/);
  });
});

describe("the conversation", () => {
  it("shows the newest daily check-in in the top card", async () => {
    await connect();
    const client = fakeClient({
      coachMessages: vi.fn(async () => [
        message({ id: "q-2", question: "Newer question?", answer: "Yes." }),
        message({
          id: "d-1",
          kind: "daily",
          question: "Morning check-in",
          answer: "How did you sleep?",
        }),
      ]),
    });
    renderScreen(client);

    expect(await screen.findByText("Daily check-in")).toBeTruthy();
    expect(screen.getByText("How did you sleep?")).toBeTruthy();
  });

  it("hides the card when no daily message exists", async () => {
    await connect();
    const client = fakeClient({
      coachMessages: vi.fn(async () => [message({ question: "Older question?" })]),
    });
    renderScreen(client);

    expect(await screen.findByText("Older question?")).toBeTruthy();
    expect(screen.queryByText("Daily check-in")).toBeNull();
  });

  it("lists the server's questions and this session's Q&As, oldest first", async () => {
    await connect();
    const client = fakeClient({
      // The server is newest first; the list must read the other way round.
      coachMessages: vi.fn(async () => [
        message({ id: "q-2", question: "Second question", answer: "Second answer" }),
        message({ id: "q-1", question: "First question", answer: "First answer" }),
      ]),
      askCoach: vi.fn(async () => ({ id: "m-9", answer: "Third answer", createdAt: NOW })),
    });
    renderScreen(client);

    await type("Third question");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Third answer")).toBeTruthy();

    const questions = screen
      .getAllByRole("listitem")
      .map((item) => item.querySelector("p")?.textContent);
    expect(questions).toEqual(["First question", "Second question", "Third question"]);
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
      return { id: "m-9", answer: "Add 5 lbs.", createdAt: NOW };
    });
    renderScreen(fakeClient({ askCoach }), { syncNow });

    const box = await type("  Should I add weight?  ");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByText("Add 5 lbs.")).toBeTruthy();
    expect(order).toEqual(["sync", "ask"]);
    expect(askCoach).toHaveBeenCalledWith({
      question: "Should I add weight?",
      history: [],
    });
    expect(box.value).toBe("");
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
      return { id: "m-9", answer: "Still here.", createdAt: NOW };
    });
    renderScreen(fakeClient({ askCoach }), { syncNow, syncWaitMs: 20 });

    await type("Are you there?");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    expect(syncNow).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Still here.")).toBeTruthy();
    expect(order).toEqual(["sync", "ask"]);
  });

  it("disables Ask while the box is empty or an answer is on its way", async () => {
    await connect();
    const pending = deferred<{ id: string; answer: string; createdAt: string }>();
    renderScreen(fakeClient({ askCoach: vi.fn(() => pending.promise) }));

    const box = (await screen.findByLabelText("Question")) as HTMLTextAreaElement;
    const ask = screen.getByRole("button", { name: "Ask" }) as HTMLButtonElement;
    expect(ask.disabled).toBe(true);

    fireEvent.change(box, { target: { value: "How is my squat?" } });
    expect(ask.disabled).toBe(false);

    fireEvent.click(ask);
    expect(ask.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(THINKING_MESSAGE);

    pending.resolve({ id: "m-9", answer: "Solid.", createdAt: NOW });
    expect(await screen.findByText("Solid.")).toBeTruthy();
    expect(ask.disabled).toBe(true);
  });

  it("renders an answer as plain text with its whitespace kept", async () => {
    await connect();
    const client = fakeClient({
      askCoach: vi.fn(async () => ({
        id: "m-9",
        answer: "**Bold**\n\nLine two",
        createdAt: NOW,
      })),
    });
    renderScreen(client);

    await type("Will you format this?");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    const answer = await screen.findByText(/Bold/);
    expect(answer.className).toContain("whitespace-pre-wrap");
    expect(answer.textContent).toBe("**Bold**\n\nLine two");
    expect(answer.querySelector("strong")).toBeNull();
  });

  it("sends only the last three Q&As as history", async () => {
    await connect();
    // The generic gives `mock.calls` the request each question was sent with.
    let asked = 0;
    const askCoach = vi.fn<(request: CoachRequest) => Promise<CoachResponse>>(
      async () => {
        asked += 1;
        return { id: `m-${asked}`, answer: `Answer ${asked}.`, createdAt: NOW };
      },
    );
    renderScreen(fakeClient({ askCoach }));

    const box = (await screen.findByLabelText("Question")) as HTMLTextAreaElement;

    for (const index of [1, 2, 3, 4]) {
      fireEvent.change(box, { target: { value: `Question ${index}` } });
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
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
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(expected);
      expect(box.value).toBe("How is my squat?");
      // Waiting is over, so the same question can be asked again.
      expect(
        (screen.getByRole("button", { name: "Ask" }) as HTMLButtonElement).disabled,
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

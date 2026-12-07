import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  COACH_TIMEOUT_MS,
  DEFAULT_TIMEOUT_MS,
  createServerClient,
  isAllowedServerUrl,
  normaliseServerUrl,
  type ApiErrorKind,
} from "./serverClient";

/**
 * `serverClient` is the app's only network code, so these tests stay at its
 * boundary: a stubbed `fetch` in, typed results or `ApiError`s out.
 *
 * The important behaviour is the *mapping* — status/code → `kind` — because
 * every screen switches on `kind`, never on an HTTP status.
 */

const BASE = "https://api.example.com";

interface FakeResponseInit {
  status?: number;
  json?: unknown;
  text?: string;
  blob?: Blob;
  contentType?: string;
}

function fakeResponse({
  status = 200,
  json,
  text,
  blob,
  contentType = "application/json",
}: FakeResponseInit = {}): Response {
  const bodyText = text ?? (json === undefined ? "" : JSON.stringify(json));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === "content-type" ? contentType : null),
    },
    json: async () => {
      if (json === undefined) throw new SyntaxError("Unexpected end of JSON input");
      return json;
    },
    text: async () => bodyText,
    blob: async () => blob ?? new Blob([]),
  } as unknown as Response;
}

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  );
  vi.stubGlobal("fetch", impl);
  return impl;
}

/** The first recorded call, with `init` normalised so assertions stay non-optional. */
function firstCall(mock: ReturnType<typeof stubFetch>): { url: string; init: RequestInit } {
  const call = mock.mock.calls[0];
  if (!call) throw new Error("fetch was never called");
  return { url: String(call[0]), init: call[1] ?? {} };
}

function client(options: { baseUrl?: string; token?: string | null } = {}) {
  return createServerClient({
    baseUrl: options.baseUrl ?? BASE,
    getToken: () => (options.token === undefined ? "token-123" : options.token),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("isAllowedServerUrl", () => {
  it.each([
    "https://api.example.com",
    "https://api.example.com/sub",
    "http://localhost",
    "http://localhost:8787",
    "http://127.0.0.1",
    "http://127.0.0.1:8787",
    "  https://api.example.com  ",
  ])("accepts %s", (url) => {
    expect(isAllowedServerUrl(url)).toBe(true);
  });

  it.each([
    "",
    "   ",
    "api.example.com",
    "not a url",
    "http://example.com",
    "http://192.168.1.10:8787",
    "ftp://example.com",
    "javascript:alert(1)",
  ])("rejects %s", (url) => {
    expect(isAllowedServerUrl(url)).toBe(false);
  });
});

describe("normaliseServerUrl", () => {
  it("trims spaces and every trailing slash", () => {
    expect(normaliseServerUrl("  https://api.example.com///  ")).toBe("https://api.example.com");
  });

  it("is applied to the client's base URL", () => {
    expect(client({ baseUrl: "https://api.example.com/" }).baseUrl).toBe(
      "https://api.example.com",
    );
  });
});

describe("sign-in and identity", () => {
  it("posts JSON to /api/v1/auth/login without a token and omits cookies", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({
        json: {
          token: "tok",
          user: { id: "u-1", username: "josh", displayName: "Josh" },
        },
      }),
    );

    const result = await client({ token: null }).login("josh", "devpassword123");

    expect(result.token).toBe("tok");
    expect(result.user.displayName).toBe("Josh");

    const { url, init } = firstCall(fetchMock);
    expect(url).toBe(`${BASE}/api/v1/auth/login`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      username: "josh",
      password: "devpassword123",
    });
  });

  it("sends a Bearer header when a token exists", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({ json: { id: "u-1", username: "josh", displayName: "Josh" } }),
    );

    await client({ token: "token-123" }).me();

    const { init } = firstCall(fetchMock);
    expect(init.headers).toMatchObject({ authorization: "Bearer token-123" });
  });

  it("sends no Authorization header when there is no token", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({ json: { id: "u-1", username: "josh", displayName: "Josh" } }),
    );

    await client({ token: null }).me();

    const { init } = firstCall(fetchMock);
    expect(init.headers).not.toHaveProperty("authorization");
  });

  it("awaits an async token getter", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({ json: { ok: true, db: true, version: "1.0.0" } }),
    );
    const asyncClient = createServerClient({
      baseUrl: BASE,
      getToken: async () => "late-token",
    });

    await asyncClient.health();

    // /healthz is unauthenticated, so no header — but the promise must not break.
    const { url, init } = firstCall(fetchMock);
    expect(url).toBe(`${BASE}/healthz`);
    expect(init.headers).not.toHaveProperty("authorization");
  });

  it("resolves logout on 204 with no body", async () => {
    stubFetch(() => fakeResponse({ status: 204 }));
    await expect(client().logout()).resolves.toBeUndefined();
  });
});

describe("error mapping", () => {
  const cases: Array<[number, string, ApiErrorKind]> = [
    [401, "unauthorized", "unauthorized"],
    // A wrong password and an expired token are both 401; the code separates them.
    [401, "invalid_credentials", "unauthorized"],
    [400, "bad_request", "bad_request"],
    [429, "rate_limited", "rate_limited"],
    [429, "busy", "busy"],
    [429, "daily_limit", "daily_limit"],
    [404, "not_found", "not_found"],
    [502, "coach_failed", "coach_failed"],
    [503, "coach_unavailable", "coach_unavailable"],
    [504, "coach_timeout", "coach_timeout"],
    [413, "too_large", "bad_request"],
    [500, "server_error", "server"],
    [503, "something_new", "server"],
  ];

  it.each(cases)("maps %i %s to kind %s", async (status, code, kind) => {
    stubFetch(() => fakeResponse({ status, json: { error: code } }));

    const error = await client().me().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.kind).toBe(kind);
    expect(apiError.status).toBe(status);
    expect(apiError.code).toBe(code);
  });

  it("maps a non-JSON error body by status alone", async () => {
    stubFetch(() => fakeResponse({ status: 502, text: "<html>bad gateway</html>" }));

    const error = (await client().me().catch((caught: unknown) => caught)) as ApiError;
    expect(error.kind).toBe("server");
    expect(error.status).toBe(502);
    expect(error.code).toBeUndefined();
  });
});

describe("offline and timeouts", () => {
  it("maps a thrown fetch (TypeError) to offline", async () => {
    stubFetch(() => {
      throw new TypeError("Failed to fetch");
    });

    await expect(client().me()).rejects.toMatchObject({ kind: "offline" });
  });

  it("fails offline without calling fetch when the browser is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const fetchMock = stubFetch(() => fakeResponse({ json: {} }));

    await expect(client().me()).rejects.toMatchObject({ kind: "offline" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it(`aborts a normal request after ${DEFAULT_TIMEOUT_MS} ms`, async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            const abort = new Error("aborted");
            abort.name = "AbortError";
            reject(abort);
          });
        }),
    );

    const pending = client().me();
    const assertion = expect(pending).rejects.toMatchObject({ kind: "timeout" });
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    await assertion;
  });

  it(`waits ${COACH_TIMEOUT_MS} ms before timing out the coach`, async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            const abort = new Error("aborted");
            abort.name = "AbortError";
            reject(abort);
          });
        }),
    );

    const pending = client().askCoach({ question: "How is my bench going?" });
    const assertion = expect(pending).rejects.toMatchObject({ kind: "timeout" });
    // Still in flight well past a normal request's budget.
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS * 3);
    await vi.advanceTimersByTimeAsync(COACH_TIMEOUT_MS - DEFAULT_TIMEOUT_MS * 3);
    await assertion;
  });
});

describe("health", () => {
  it("returns the healthz body", async () => {
    stubFetch(() => fakeResponse({ json: { ok: true, db: true, version: "1.0.0" } }));

    await expect(client().health()).resolves.toEqual({ ok: true, db: true, version: "1.0.0" });
  });

  it("surfaces a database that is down without throwing", async () => {
    stubFetch(() => fakeResponse({ json: { ok: true, db: false, version: "1.0.0" } }));

    await expect(client().health()).resolves.toMatchObject({ db: false });
  });

  it("flags a response that is not a peakHEALTH server", async () => {
    stubFetch(() => fakeResponse({ json: { message: "hello" } }));

    const error = (await client().health().catch((caught: unknown) => caught)) as ApiError;
    expect(error.kind).toBe("server");
    expect(error.code).toBe("not_peakhealth");
  });
});

describe("sync", () => {
  it("rejects a batch over 200 locally", async () => {
    const fetchMock = stubFetch(() => fakeResponse({ json: {} }));
    const changes = Array.from({ length: 201 }, (_unused, index) => ({
      table: "sets",
      row: { id: `set-${index}`, updated_at: "2026-01-01T00:00:00.000Z" },
    }));

    await expect(client().push(changes)).rejects.toMatchObject({
      kind: "bad_request",
      code: "too_many_changes",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts exactly 200 changes and returns the three outcomes", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({
        json: {
          accepted: ["a"],
          stale: ["b"],
          rejected: [{ id: "c", table: "gyms", reason: "duplicate" }],
        },
      }),
    );
    const changes = Array.from({ length: 200 }, (_unused, index) => ({
      table: "sets",
      row: { id: `set-${index}`, updated_at: "2026-01-01T00:00:00.000Z" },
    }));

    const result = await client().push(changes);

    expect(result.accepted).toEqual(["a"]);
    expect(result.stale).toEqual(["b"]);
    expect(result.rejected[0].reason).toBe("duplicate");
    const { url, init } = firstCall(fetchMock);
    expect(url).toBe(`${BASE}/api/v1/sync/push`);
    expect(JSON.parse(String(init.body)).changes).toHaveLength(200);
  });

  it("pulls with cursor and limit, clamping the limit the server accepts", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({ json: { changes: [], nextCursor: 42, hasMore: false } }),
    );

    const result = await client().pull(41, 5000);

    expect(result.nextCursor).toBe(42);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/v1/sync/pull?cursor=41&limit=1000`);
  });

  it("defaults the pull cursor to 0 and the limit to 500", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({ json: { changes: [], nextCursor: 0, hasMore: false } }),
    );

    await client().pull(0);

    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/v1/sync/pull?cursor=0&limit=500`);
  });
});

describe("avatars", () => {
  it("uploads raw bytes with the image content type, not JSON", async () => {
    const fetchMock = stubFetch(() => fakeResponse({ json: { avatarVersion: 1_700_000_000_000 } }));
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });

    const result = await client().uploadAvatar(blob, "image/png");

    expect(result.avatarVersion).toBe(1_700_000_000_000);
    const { url, init } = firstCall(fetchMock);
    expect(url).toBe(`${BASE}/api/v1/avatar`);
    expect(init.method).toBe("PUT");
    expect(init.headers).toMatchObject({ "content-type": "image/png" });
    expect(init.body).toBe(blob);
  });

  it("returns the avatar as a blob", async () => {
    const blob = new Blob([new Uint8Array([9])], { type: "image/webp" });
    stubFetch(() => fakeResponse({ blob, contentType: "image/webp" }));

    const result = await client().getAvatar();

    expect(result).toBe(blob);
  });

  it("deletes with DELETE and stops at a 204", async () => {
    const fetchMock = stubFetch(() => fakeResponse({ status: 204 }));

    await expect(client().deleteAvatar()).resolves.toBeUndefined();
    expect(firstCall(fetchMock).init.method).toBe("DELETE");
  });
});

describe("coach", () => {
  it("posts the question and history", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({ json: { id: "m-1", answer: "Add a rep.", createdAt: "2026-01-01T00:00:00.000Z" } }),
    );

    const result = await client().askCoach({
      question: "Should I add weight?",
      history: [{ role: "user", text: "Bench is stuck." }],
    });

    expect(result.answer).toBe("Add a rep.");
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/v1/coach`);
    expect(JSON.parse(String(firstCall(fetchMock).init.body))).toEqual({
      question: "Should I add weight?",
      history: [{ role: "user", text: "Bench is stuck." }],
    });
  });

  it("rejects an empty question and more than six history turns locally", async () => {
    const fetchMock = stubFetch(() => fakeResponse({ json: {} }));

    await expect(client().askCoach({ question: "" })).rejects.toMatchObject({
      kind: "bad_request",
    });

    const history = Array.from({ length: 7 }, () => ({ role: "user" as const, text: "hi" }));
    await expect(
      client().askCoach({ question: "Why?", history }),
    ).rejects.toMatchObject({ kind: "bad_request" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads stored messages newest-first from the server", async () => {
    const fetchMock = stubFetch(() =>
      fakeResponse({
        json: [
          {
            id: "m-2",
            kind: "question",
            question: "How is my squat?",
            answer: "Fine.",
            error: null,
            createdAt: "2026-01-02T00:00:00.000Z",
          },
        ],
      }),
    );

    const messages = await client().coachMessages();

    expect(messages[0].kind).toBe("question");
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/v1/coach/messages?limit=20`);
  });

  it("clamps the message limit to the server's maximum", async () => {
    const fetchMock = stubFetch(() => fakeResponse({ json: [] }));

    await client().coachMessages(999);

    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/v1/coach/messages?limit=50`);
  });
});

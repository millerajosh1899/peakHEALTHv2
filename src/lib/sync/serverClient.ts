/**
 * The app's only door to the home server (v3 brief §2).
 *
 * A thin, typed `fetch` wrapper. It holds no state of its own: the base URL and
 * the token getter are supplied by the caller, so nothing here can hard-code a
 * server address or reach around `meta` (AD-4).
 *
 * Every failure surfaces as an {@link ApiError} with a `kind` the UI can switch
 * on, so screens never inspect HTTP status codes themselves.
 */
import {
  COACH_DEFAULT_MESSAGE_LIMIT,
  COACH_MAX_QUESTION,
  COACH_MAX_HISTORY,
  COACH_MAX_HISTORY_TEXT,
  COACH_MAX_MESSAGE_LIMIT,
  PULL_DEFAULT_LIMIT,
  PULL_MAX_LIMIT,
  PUSH_MAX_CHANGES,
  isHealthResponse,
  type AvatarContentType,
  type AvatarUploadResponse,
  type CoachMessage,
  type CoachRequest,
  type CoachResponse,
  type CoachTurn,
  type HealthResponse,
  type LoginResponse,
  type PullResponse,
  type PushResponse,
  type ServerUser,
  type SyncChange,
} from "./apiTypes";

/**
 * Why a call failed, in the vocabulary the UI needs.
 *
 * `offline` and `timeout` are raised before/around the socket; the rest come
 * from the server's status plus its `error` code.
 */
export type ApiErrorKind =
  | "offline"
  | "unauthorized"
  | "rate_limited"
  | "busy"
  | "daily_limit"
  | "coach_unavailable"
  | "coach_timeout"
  | "coach_failed"
  | "bad_request"
  | "not_found"
  | "server"
  | "timeout";

/**
 * A typed API failure.
 *
 * `code` keeps the server's own `error` string where there is one, which is how
 * a caller tells `invalid_credentials` (wrong password) from a plain
 * `unauthorized` (expired token) — both are kind `unauthorized`.
 */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly code?: string;

  constructor(
    kind: ApiErrorKind,
    details: { status?: number; code?: string; message?: string } = {},
  ) {
    super(details.message ?? kind);
    this.name = "ApiError";
    this.kind = kind;
    this.status = details.status;
    this.code = details.code;
  }
}

/** Default request timeout (the coach endpoint gets its own, much longer one). */
export const DEFAULT_TIMEOUT_MS = 15_000;

/** `POST /api/v1/coach` can take up to ~90 s, so it waits 95 s. */
export const COACH_TIMEOUT_MS = 95_000;

/** `https://…`, or plain `http://` for a loopback address only. */
export function isAllowedServerUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }

  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") {
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  }
  return false;
}

/** Trim surrounding whitespace and every trailing slash, so paths append cleanly. */
export function normaliseServerUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

/** Reads the stored bearer token (from `meta.authToken` in the app). */
export type TokenGetter = () => string | null | Promise<string | null>;

export interface ServerClientOptions {
  /** `meta.serverUrl` — trimmed here, never hard-coded. */
  baseUrl: string;
  getToken: TokenGetter;
}

export interface ServerClient {
  readonly baseUrl: string;
  health: () => Promise<HealthResponse>;
  login: (username: string, password: string) => Promise<LoginResponse>;
  logout: () => Promise<void>;
  me: () => Promise<ServerUser>;
  push: (changes: SyncChange[]) => Promise<PushResponse>;
  pull: (cursor: number, limit?: number) => Promise<PullResponse>;
  uploadAvatar: (bytes: Blob, contentType: AvatarContentType) => Promise<AvatarUploadResponse>;
  getAvatar: () => Promise<Blob>;
  deleteAvatar: () => Promise<void>;
  askCoach: (request: CoachRequest) => Promise<CoachResponse>;
  coachMessages: (limit?: number) => Promise<CoachMessage[]>;
}

interface SendOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** JSON body; sets `content-type: application/json`. */
  body?: unknown;
  /** Raw body (avatar upload); sets its own content type. */
  raw?: { body: BodyInit; contentType: string };
  auth?: boolean;
  timeoutMs?: number;
}

/** Map the server's status + `error` code onto a UI-facing kind. */
function mapApiError(status: number, code: string | undefined): ApiError {
  const byCode: Record<string, ApiErrorKind> = {
    unauthorized: "unauthorized",
    invalid_credentials: "unauthorized",
    rate_limited: "rate_limited",
    busy: "busy",
    daily_limit: "daily_limit",
    coach_unavailable: "coach_unavailable",
    coach_timeout: "coach_timeout",
    coach_failed: "coach_failed",
    bad_request: "bad_request",
    // `too_large` and `bad_image` have no kind of their own; they are client
    // mistakes about the payload, so they surface as `bad_request` with the
    // server's exact code preserved.
    too_large: "bad_request",
    bad_image: "bad_request",
    not_found: "not_found",
  };

  if (code && byCode[code]) return new ApiError(byCode[code], { status, code });

  if (status === 401) return new ApiError("unauthorized", { status, code });
  if (status === 404) return new ApiError("not_found", { status, code });
  if (status >= 500) return new ApiError("server", { status, code });
  return new ApiError("bad_request", { status, code });
}

/** Pull the `error` code out of a response body without throwing on garbage. */
async function readErrorCode(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    if (!text) return undefined;
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && "error" in parsed) {
      const code = (parsed as { error: unknown }).error;
      return typeof code === "string" ? code : undefined;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

export function createServerClient({
  baseUrl,
  getToken,
}: ServerClientOptions): ServerClient {
  const base = normaliseServerUrl(baseUrl);

  async function send(path: string, options: SendOptions = {}): Promise<Response> {
    const { method = "GET", body, raw, auth = true, timeoutMs = DEFAULT_TIMEOUT_MS } = options;

    if (!base) {
      throw new ApiError("bad_request", { code: "invalid_server_url" });
    }
    // Per the brief: a request attempted while the browser knows it is offline
    // is an `offline` failure, not a network error.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new ApiError("offline");
    }
    if (typeof fetch !== "function") {
      throw new ApiError("offline");
    }

    const headers: Record<string, string> = {};
    let payload: BodyInit | undefined;

    if (raw) {
      headers["content-type"] = raw.contentType;
      payload = raw.body;
    } else if (body !== undefined) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }

    if (auth) {
      const token = await getToken();
      if (token) headers.authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      () => controller.abort(),
      timeoutMs,
    );

    let response: Response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers,
        body: payload,
        credentials: "omit",
        signal: controller.signal,
      });
    } catch (error) {
      // An abort we caused is a timeout; anything else is the network.
      if (controller.signal.aborted || isAbortError(error)) {
        throw new ApiError("timeout", { message: `Request timed out after ${timeoutMs} ms` });
      }
      throw new ApiError("offline", {
        message: error instanceof Error ? error.message : "Network request failed",
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw mapApiError(response.status, await readErrorCode(response));
    }

    return response;
  }

  async function readJson<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T;
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError("server", { status: response.status, code: "invalid_json" });
    }
  }

  return {
    baseUrl: base,

    async health() {
      const response = await send("/healthz", { auth: false });
      const body = await readJson<unknown>(response);
      // Anything that is not the documented shape means we are talking to
      // something that is not a peakHEALTH server (Phase 4 shows that message).
      if (!isHealthResponse(body)) {
        throw new ApiError("server", { status: response.status, code: "not_peakhealth" });
      }
      return body;
    },

    async login(username, password) {
      const response = await send("/api/v1/auth/login", {
        method: "POST",
        auth: false,
        body: { username, password },
      });
      return readJson<LoginResponse>(response);
    },

    async logout() {
      await send("/api/v1/auth/logout", { method: "POST" });
    },

    async me() {
      const response = await send("/api/v1/me");
      return readJson<ServerUser>(response);
    },

    async push(changes) {
      // The contract caps a batch at 200; catching it here turns a wasted
      // round trip into a programming error the tests can see.
      if (changes.length > PUSH_MAX_CHANGES) {
        throw new ApiError("bad_request", { code: "too_many_changes" });
      }
      const response = await send("/api/v1/sync/push", {
        method: "POST",
        body: { changes },
      });
      return readJson<PushResponse>(response);
    },

    async pull(cursor, limit = PULL_DEFAULT_LIMIT) {
      const bounded = Math.min(Math.max(1, Math.trunc(limit)), PULL_MAX_LIMIT);
      const query = new URLSearchParams({
        cursor: String(Math.max(0, Math.trunc(cursor))),
        limit: String(bounded),
      });
      const response = await send(`/api/v1/sync/pull?${query.toString()}`);
      return readJson<PullResponse>(response);
    },

    async uploadAvatar(bytes, contentType) {
      const response = await send("/api/v1/avatar", {
        method: "PUT",
        raw: { body: bytes, contentType },
      });
      return readJson<AvatarUploadResponse>(response);
    },

    async getAvatar() {
      const response = await send("/api/v1/avatar");
      return response.blob();
    },

    async deleteAvatar() {
      await send("/api/v1/avatar", { method: "DELETE" });
    },

    async askCoach(request) {
      if (request.question.length === 0 || request.question.length > COACH_MAX_QUESTION) {
        throw new ApiError("bad_request", { code: "bad_request" });
      }
      const history = request.history ?? [];
      if (history.length > COACH_MAX_HISTORY) {
        throw new ApiError("bad_request", { code: "bad_request" });
      }
      if (history.some((turn: CoachTurn) => turn.text.length > COACH_MAX_HISTORY_TEXT)) {
        throw new ApiError("bad_request", { code: "bad_request" });
      }

      const response = await send("/api/v1/coach", {
        method: "POST",
        timeoutMs: COACH_TIMEOUT_MS,
        body: { question: request.question, history },
      });
      return readJson<CoachResponse>(response);
    },

    async coachMessages(limit = COACH_DEFAULT_MESSAGE_LIMIT) {
      const bounded = Math.min(Math.max(1, Math.trunc(limit)), COACH_MAX_MESSAGE_LIMIT);
      const response = await send(`/api/v1/coach/messages?limit=${bounded}`);
      return readJson<CoachMessage[]>(response);
    },
  };
}

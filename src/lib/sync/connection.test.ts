import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Gym } from "../db-types";
import { db } from "../db";
import { LOCAL_USER_ID } from "../ids";
import { META_KEYS, getAuthToken, getAuthUser, getServerUrl, setMeta, setServerUrl } from "../meta";
import type { ServerUser } from "./apiTypes";
import {
  cancelMoveToAccount,
  confirmMoveToAccount,
  dismissServerSetupBanner,
  forgetServer,
  readConnectionStatus,
  saveServerUrl,
  signIn,
  signOut,
  testConnection,
} from "./connection";
import { getStorageMode, pendingOutboxCount, setStorageMode } from "./outbox";
import { ApiError, type ServerClient } from "./serverClient";

const USER: ServerUser = { id: "user-1", username: "josh", displayName: "Josh" };

function fakeClient(overrides: Partial<ServerClient> = {}): ServerClient {
  return {
    baseUrl: "https://server.test",
    health: vi.fn(async () => ({ ok: true, db: true, version: "1.0.0" })),
    login: vi.fn(async () => ({ token: "token-1", user: USER })),
    logout: vi.fn(async () => undefined),
    me: vi.fn(async () => USER),
    push: vi.fn(),
    pull: vi.fn(),
    uploadAvatar: vi.fn(),
    getAvatar: vi.fn(),
    deleteAvatar: vi.fn(),
    askCoach: vi.fn(),
    coachMessages: vi.fn(),
    ...overrides,
  } as ServerClient;
}

/** A factory that hands out one prepared client, recording the address used. */
function factory(client: ServerClient) {
  return vi.fn(() => client);
}

async function resetDatabase() {
  await db.delete();
  await db.open();
}

/** Write a minimal row in a real synced table to move between accounts. */
async function writeGym(id: string, userId: string) {
  await db.gyms.put({ id, user_id: userId } as unknown as Gym);
}

beforeEach(async () => {
  await resetDatabase();
});

describe("test connection", () => {
  it("rejects an address that is not https or a local server", async () => {
    const createClient = factory(fakeClient());

    await expect(testConnection("http://example.com", { createClient })).resolves.toEqual({
      kind: "invalid_url",
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("reports the server version when everything is up", async () => {
    const result = await testConnection("https://api.example.com/", {
      createClient: factory(fakeClient()),
    });

    expect(result).toEqual({ kind: "ok", version: "1.0.0" });
  });

  it("trims the address before calling the server", async () => {
    const createClient = factory(fakeClient());

    await testConnection("  https://api.example.com///  ", { createClient });

    expect(createClient).toHaveBeenCalledWith("https://api.example.com");
  });

  it("says the database is down when /healthz reports db: false", async () => {
    const client = fakeClient({
      health: vi.fn(async () => ({ ok: true, db: false, version: "1.0.0" })),
    });

    await expect(
      testConnection("https://api.example.com", { createClient: factory(client) }),
    ).resolves.toEqual({ kind: "db_down" });
  });

  it("cannot reach an address whose connection fails", async () => {
    for (const kind of ["offline", "timeout"] as const) {
      const client = fakeClient({ health: vi.fn(async () => Promise.reject(new ApiError(kind))) });

      await expect(
        testConnection("https://api.example.com", { createClient: factory(client) }),
      ).resolves.toEqual({ kind: "unreachable" });
    }
  });

  it("recognises a host that answers but is not this API", async () => {
    const notApi = fakeClient({
      health: vi.fn(async () => {
        throw new ApiError("server", { status: 200, code: "not_peakhealth" });
      }),
    });
    const htmlPage = fakeClient({
      health: vi.fn(async () => {
        throw new ApiError("not_found", { status: 404 });
      }),
    });

    await expect(
      testConnection("https://api.example.com", { createClient: factory(notApi) }),
    ).resolves.toEqual({ kind: "not_peakhealth" });
    await expect(
      testConnection("https://api.example.com", { createClient: factory(htmlPage) }),
    ).resolves.toEqual({ kind: "not_peakhealth" });
  });

  it("treats a broken server as unreachable rather than as another product", async () => {
    const client = fakeClient({
      health: vi.fn(async () => {
        throw new ApiError("server", { status: 503 });
      }),
    });

    await expect(
      testConnection("https://api.example.com", { createClient: factory(client) }),
    ).resolves.toEqual({ kind: "unreachable" });
  });

  it("never saves the address or signs in", async () => {
    const client = fakeClient();
    await testConnection("https://api.example.com", { createClient: factory(client) });

    expect(await getServerUrl()).toBeNull();
    expect(client.login).not.toHaveBeenCalled();
  });
});

describe("the saved address", () => {
  it("trims spaces and trailing slashes before saving", async () => {
    await expect(saveServerUrl(" https://api.example.com/// ")).resolves.toEqual({
      ok: true,
      url: "https://api.example.com",
    });
    expect(await getServerUrl()).toBe("https://api.example.com");
  });

  it("refuses an address that is not allowed and keeps the old one", async () => {
    await setServerUrl("https://old.example.com");

    await expect(saveServerUrl("http://example.com")).resolves.toEqual({ ok: false });
    expect(await getServerUrl()).toBe("https://old.example.com");
  });

  it("forgets the address and its user, keeping every row", async () => {
    await setServerUrl("https://api.example.com");
    await setMeta(META_KEYS.authUser, JSON.stringify(USER));
    await writeGym("g1", USER.id);

    await forgetServer();

    expect(await getServerUrl()).toBeNull();
    expect(await getAuthUser()).toBeNull();
    expect(await db.gyms.count()).toBe(1);
  });
});

describe("connection status", () => {
  it("is not connected on a device that never had a server", async () => {
    await expect(readConnectionStatus()).resolves.toEqual({ kind: "not_connected" });
  });

  it("is signed in only when the token and user are both stored", async () => {
    await setServerUrl("https://api.example.com");
    await setMeta(META_KEYS.authToken, "token-1");
    await setMeta(META_KEYS.authUser, JSON.stringify(USER));

    await expect(readConnectionStatus()).resolves.toEqual({
      kind: "signed_in",
      serverUrl: "https://api.example.com",
      user: USER,
    });
  });

  it("is signed out when the session is gone but the account is known", async () => {
    await setServerUrl("https://api.example.com");
    await setMeta(META_KEYS.authUser, JSON.stringify(USER));

    await expect(readConnectionStatus()).resolves.toEqual({
      kind: "signed_out",
      serverUrl: "https://api.example.com",
      user: USER,
    });
  });
});

describe("signing in", () => {
  it("reports wrong credentials and stores nothing", async () => {
    const client = fakeClient({
      login: vi.fn(async () => {
        throw new ApiError("unauthorized", { status: 401, code: "invalid_credentials" });
      }),
    });

    await expect(
      signIn(
        { serverUrl: "https://api.example.com", username: "josh", password: "nope" },
        { createClient: factory(client) },
      ),
    ).resolves.toEqual({ kind: "failed", error: "unauthorized", status: 401 });

    expect(await getServerUrl()).toBeNull();
    expect(await getAuthToken()).toBeNull();
    expect(await getStorageMode()).toBe("local");
  });

  it("adopts the account: rewrites and queues every row", async () => {
    await writeGym("g1", LOCAL_USER_ID);
    await writeGym("g2", LOCAL_USER_ID);

    const outcome = await signIn(
      { serverUrl: "https://api.example.com/", username: "josh", password: "devpassword123" },
      { createClient: factory(fakeClient()) },
    );

    expect(outcome).toEqual({ kind: "signed_in", user: USER, movedRows: 2 });
    expect(await getServerUrl()).toBe("https://api.example.com");
    expect(await getAuthToken()).toBe("token-1");
    expect(await getAuthUser()).toEqual(USER);
    expect(await getStorageMode()).toBe("server");
    expect(await pendingOutboxCount()).toBe(2);

    const gym = await db.gyms.get("g1");
    expect(gym?.user_id).toBe(USER.id);
  });

  it("clears the one-time setup banner on a successful sign-in", async () => {
    await setMeta(META_KEYS.needsServerSetup, "1");

    await signIn(
      { serverUrl: "https://api.example.com", username: "josh", password: "devpassword123" },
      { createClient: factory(fakeClient()) },
    );

    expect(await dismissServerSetupBanner()).toBeUndefined();
  });

  it("asks before moving rows that belong to another account", async () => {
    await writeGym("g1", LOCAL_USER_ID);
    await writeGym("g2", "old-user");

    const outcome = await signIn(
      { serverUrl: "https://api.example.com", username: "josh", password: "devpassword123" },
      { createClient: factory(fakeClient()) },
    );

    expect(outcome).toEqual({ kind: "confirm_move", user: USER, foreignRows: 1 });
    // The session is stored (the brief orders it before the question) but the
    // rows have not moved and the device is still local.
    expect(await getAuthToken()).toBe("token-1");
    expect(await getStorageMode()).toBe("local");
    expect((await db.gyms.get("g2"))?.user_id).toBe("old-user");
    expect(await pendingOutboxCount()).toBe(0);
  });

  it("moves the rows when the confirmation is accepted", async () => {
    await writeGym("g1", LOCAL_USER_ID);
    await writeGym("g2", "old-user");

    await expect(confirmMoveToAccount(USER)).resolves.toBe(2);

    expect((await db.gyms.get("g2"))?.user_id).toBe(USER.id);
    expect(await getStorageMode()).toBe("server");
    expect(await pendingOutboxCount()).toBe(2);
  });

  it("signs back out and keeps every row when the move is cancelled", async () => {
    await setServerUrl("https://api.example.com");
    await setMeta(META_KEYS.authToken, "token-1");
    await setMeta(META_KEYS.authUser, JSON.stringify(USER));
    await writeGym("g1", LOCAL_USER_ID);

    const client = fakeClient();
    await cancelMoveToAccount({ createClient: factory(client) });

    expect(client.logout).toHaveBeenCalledTimes(1);
    expect(await getAuthToken()).toBeNull();
    expect(await getAuthUser()).toBeNull();
    expect(await getStorageMode()).toBe("local");
    expect(await db.gyms.count()).toBe(1);
  });

  it("cancels even when the server cannot be reached", async () => {
    await setMeta(META_KEYS.authToken, "token-1");
    const client = fakeClient({
      logout: vi.fn(async () => {
        throw new ApiError("offline");
      }),
    });

    await expect(cancelMoveToAccount({ createClient: factory(client) })).resolves.toBeUndefined();
    expect(await getAuthToken()).toBeNull();
  });
});

describe("signing out", () => {
  it("keeps the rows and returns the device to local mode", async () => {
    await setServerUrl("https://api.example.com");
    await setMeta(META_KEYS.authToken, "token-1");
    await setMeta(META_KEYS.authUser, JSON.stringify(USER));
    await setMeta(META_KEYS.pullCursor, "42");
    await setStorageMode("server");
    await writeGym("g1", USER.id);

    const client = fakeClient();
    await signOut({ eraseData: false }, { createClient: factory(client) });

    expect(client.logout).toHaveBeenCalledTimes(1);
    expect(await getAuthToken()).toBeNull();
    expect(await getAuthUser()).toBeNull();
    expect(await getStorageMode()).toBe("local");
    expect(await db.meta.get(META_KEYS.pullCursor)).toBeUndefined();
    expect(await db.gyms.count()).toBe(1);
  });

  it("erases the workout data only when asked, keeping the settings", async () => {
    await setMeta(META_KEYS.authToken, "token-1");
    await setMeta(META_KEYS.navOrientationPinned, "1");
    await setStorageMode("server");
    await writeGym("g1", USER.id);

    await signOut({ eraseData: true }, { createClient: factory(fakeClient()) });

    expect(await db.gyms.count()).toBe(0);
    expect(await pendingOutboxCount()).toBe(0);
    expect(await db.meta.get(META_KEYS.navOrientationPinned)).toBeDefined();
    expect(await getStorageMode()).toBe("local");
  });

  it("signs out even when the server cannot be reached", async () => {
    await setMeta(META_KEYS.authToken, "token-1");
    const client = fakeClient({
      logout: vi.fn(async () => {
        throw new ApiError("timeout");
      }),
    });

    await signOut({ eraseData: false }, { createClient: factory(client) });

    expect(await getAuthToken()).toBeNull();
  });
});

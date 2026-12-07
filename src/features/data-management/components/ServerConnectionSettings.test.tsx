import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { db } from "@/lib/db";
import { META_KEYS, setMeta, setServerUrl } from "@/lib/meta";
import type { ServerUser } from "@/lib/sync/apiTypes";
import { resetServerAvatarCache } from "@/lib/sync/avatar";
import { ApiError, type ServerClient } from "@/lib/sync/serverClient";
import { ServerConnectionSettings } from "./ServerConnectionSettings";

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
  } as unknown as ServerClient;
}

function renderSection(client: ServerClient) {
  return render(
    <ToastProvider>
      <ServerConnectionSettings createClient={() => client} />
    </ToastProvider>,
  );
}

/** `@testing-library/jest-dom` is not a dependency, so check DOM properties. */
function field(label: string): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

function typeAddress(value: string) {
  fireEvent.change(field("Server address"), { target: { value } });
}

beforeEach(async () => {
  // Clear rather than close: a live query from the previous render is still
  // subscribed, and closing the database under it throws DatabaseClosedError.
  for (const name of ["profiles", "gyms", "meta", "outbox"] as const) {
    await db.table(name).clear();
  }
  resetServerAvatarCache();
  // Nothing in this file may reach the network: the engine's background sync
  // would otherwise try the example address for real.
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

describe("the server address field", () => {
  it("says how to fix an address that is not allowed, and disables Sign in", () => {
    renderSection(fakeClient());
    typeAddress("http://example.com");

    expect(
      screen.getByText("Use an https:// address (http is only allowed for localhost)"),
    ).toBeTruthy();
    expect(button("Sign in").disabled).toBe(true);
  });

  it("keeps Sign in disabled until a username and password are typed", () => {
    renderSection(fakeClient());
    typeAddress("https://api.example.com");

    expect(button("Sign in").disabled).toBe(true);

    fireEvent.change(field("Username"), { target: { value: "josh" } });
    expect(button("Sign in").disabled).toBe(true);

    fireEvent.change(field("Password"), { target: { value: "devpassword123" } });
    expect(button("Sign in").disabled).toBe(false);
  });
});

describe("Test connection", () => {
  it("shows the server version and never signs in or saves", async () => {
    const client = fakeClient();
    renderSection(client);
    typeAddress("https://api.example.com");

    fireEvent.click(button("Test connection"));

    expect(
      await screen.findByText("Connected: peakHEALTH server version 1.0.0"),
    ).toBeTruthy();
    expect(client.login).not.toHaveBeenCalled();
    // Still signed out: the address was tested, not connected.
    expect(screen.queryByText(/Signed in as/)).toBeNull();
  });

  it("says the database is down", async () => {
    renderSection(
      fakeClient({ health: vi.fn(async () => ({ ok: true, db: false, version: "1.0.0" })) }),
    );
    typeAddress("https://api.example.com");

    fireEvent.click(button("Test connection"));

    expect(
      await screen.findByText("Server reached but its database is down"),
    ).toBeTruthy();
  });

  it("cannot reach an address with nothing listening", async () => {
    renderSection(
      fakeClient({
        health: vi.fn(async () => {
          throw new ApiError("offline");
        }),
      }),
    );
    typeAddress("https://api.example.com");

    fireEvent.click(button("Test connection"));

    expect(
      await screen.findByText(
        "Can't reach this address. Check it's typed correctly and the server is on.",
      ),
    ).toBeTruthy();
  });

  it("recognises a host that is not a peakHEALTH server", async () => {
    renderSection(
      fakeClient({
        health: vi.fn(async () => {
          throw new ApiError("server", { status: 200, code: "not_peakhealth" });
        }),
      }),
    );
    typeAddress("https://api.example.com");

    fireEvent.click(button("Test connection"));

    expect(
      await screen.findByText("This doesn't look like a peakHEALTH server"),
    ).toBeTruthy();
  });
});

describe("signing in", () => {
  it("shows the connected status once the user is signed in", async () => {
    renderSection(fakeClient());
    typeAddress("https://api.example.com");
    fireEvent.change(field("Username"), { target: { value: "josh" } });
    fireEvent.change(field("Password"), { target: { value: "devpassword123" } });

    fireEvent.click(button("Sign in"));

    expect(
      await screen.findByText("Connected to https://api.example.com"),
    ).toBeTruthy();
    expect(screen.getByText("Josh")).toBeTruthy();
  });

  it("says the password is wrong and keeps the address typed", async () => {
    renderSection(
      fakeClient({
        login: vi.fn(async () => {
          throw new ApiError("unauthorized", { status: 401, code: "invalid_credentials" });
        }),
      }),
    );
    typeAddress("https://api.example.com");
    fireEvent.change(field("Username"), { target: { value: "josh" } });
    fireEvent.change(field("Password"), { target: { value: "nope" } });

    fireEvent.click(button("Sign in"));

    expect(await screen.findByText("Wrong username or password.")).toBeTruthy();
    expect(field("Server address").value).toBe("https://api.example.com");
    expect(screen.queryByText(/Signed in as/)).toBeNull();
  });

  it("asks a signed-out device to sign in again with its username filled", async () => {
    await setServerUrl("https://api.example.com");
    await setMeta(META_KEYS.authUser, JSON.stringify(USER));

    renderSection(fakeClient());

    expect(await screen.findByText("Signed out — sign in again")).toBeTruthy();
    await waitFor(() => expect(field("Username").value).toBe("josh"));
  });
});

describe("the one-time setup banner", () => {
  it("shows while the flag is set and clears when dismissed", async () => {
    await setMeta(META_KEYS.needsServerSetup, "1");

    renderSection(fakeClient());

    expect(await screen.findByText(/Cloud sync has moved to your home server/)).toBeTruthy();

    fireEvent.click(button("Dismiss"));

    await waitFor(() =>
      expect(screen.queryByText(/Cloud sync has moved to your home server/)).toBeNull(),
    );
    expect(await db.meta.get(META_KEYS.needsServerSetup)).toBeUndefined();
  });
});

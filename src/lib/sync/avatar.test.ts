import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setServerUrl } from "../meta";
import {
  getServerAvatarObjectUrl,
  isServerAvatar,
  removeServerAvatar,
  resetServerAvatarCache,
  serverAvatarUrl,
  serverAvatarVersion,
  uploadServerAvatar,
} from "./avatar";
import { ApiError, type ServerClient } from "./serverClient";

const UPLOADED = 1_720_000_000_000;

function fakeClient(overrides: Partial<ServerClient> = {}): ServerClient {
  return {
    baseUrl: "https://server.test",
    getAvatar: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
    uploadAvatar: vi.fn(async () => ({ avatarVersion: UPLOADED })),
    deleteAvatar: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as ServerClient;
}

function factory(client: ServerClient) {
  return vi.fn(() => client);
}

let revokeObjectURL: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  await setServerUrl("https://api.example.com");
  resetServerAvatarCache();
  revokeObjectURL = vi.fn();

  let created = 0;
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => `blob:avatar-${(created += 1)}`),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revokeObjectURL,
  });

  // jsdom has no canvas: stub only the pixel work, not our own code.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
    callback(new Blob(["png"], { type: "image/png" }));
  });
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 800, height: 600, close: vi.fn() })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function imageFile(type = "image/png", bytes = 4): File {
  return new File([new Uint8Array(bytes)], "avatar", { type });
}

describe("server avatar references", () => {
  it("recognises only the server: form", () => {
    expect(isServerAvatar("server:123")).toBe(true);
    expect(isServerAvatar("data:image/png;base64,abc")).toBe(false);
    expect(isServerAvatar(null)).toBe(false);
  });

  it("writes and reads the stored reference", () => {
    expect(serverAvatarUrl(123.9)).toBe("server:123");
    expect(serverAvatarVersion("server:123")).toBe(123);
    expect(serverAvatarVersion("server:not-a-number")).toBeNull();
    expect(serverAvatarVersion("data:image/png;base64,abc")).toBeNull();
  });
});

describe("displaying a server avatar", () => {
  it("leaves a local avatar alone and never asks the server", async () => {
    const createClient = factory(fakeClient());

    await expect(
      getServerAvatarObjectUrl("data:image/png;base64,abc", createClient),
    ).resolves.toBeNull();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("fetches once and reuses the object URL for the same version", async () => {
    const client = fakeClient();

    const first = await getServerAvatarObjectUrl("server:1", factory(client));
    const second = await getServerAvatarObjectUrl("server:1", factory(client));

    expect(first).toBe("blob:avatar-1");
    expect(second).toBe(first);
    expect(client.getAvatar).toHaveBeenCalledTimes(1);
  });

  it("fetches the new version and revokes the old object URL", async () => {
    await getServerAvatarObjectUrl("server:1", factory(fakeClient()));

    const next = await getServerAvatarObjectUrl("server:2", factory(fakeClient()));

    expect(next).toBe("blob:avatar-2");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:avatar-1");
  });

  it("revokes everything when the session ends", async () => {
    await getServerAvatarObjectUrl("server:1", factory(fakeClient()));

    resetServerAvatarCache();

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:avatar-1");
  });
});

describe("uploading a server avatar", () => {
  it("refuses a file that is not an allowed image type", async () => {
    const client = fakeClient();

    await expect(
      uploadServerAvatar(imageFile("image/gif"), factory(client)),
    ).rejects.toThrow("Choose a JPEG, PNG or WebP image");
    expect(client.uploadAvatar).not.toHaveBeenCalled();
  });

  it("refuses a file over 2 MB", async () => {
    const client = fakeClient();

    await expect(
      uploadServerAvatar(imageFile("image/png", 2 * 1024 * 1024 + 1), factory(client)),
    ).rejects.toThrow("too large");
    expect(client.uploadAvatar).not.toHaveBeenCalled();
  });

  it("uploads a resized PNG and reports the new version", async () => {
    const client = fakeClient();

    await expect(uploadServerAvatar(imageFile(), factory(client))).resolves.toBe(
      UPLOADED,
    );
    expect(client.uploadAvatar).toHaveBeenCalledTimes(1);

    const [blob, contentType] = vi.mocked(client.uploadAvatar).mock.calls[0];
    expect(blob).toBeInstanceOf(Blob);
    expect(contentType).toBe("image/png");
  });

  it("throws when no server address is saved", async () => {
    await setServerUrl(null);

    await expect(uploadServerAvatar(imageFile(), factory(fakeClient()))).rejects.toThrow(
      "Connect to your home server first",
    );
  });
});

describe("deleting a server avatar", () => {
  it("deletes on the server and forgets the cached image", async () => {
    const client = fakeClient();
    await getServerAvatarObjectUrl("server:1", factory(fakeClient()));

    await removeServerAvatar(factory(client));

    expect(client.deleteAvatar).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:avatar-1");
  });

  it("treats an already-deleted avatar as deleted", async () => {
    const client = fakeClient({
      deleteAvatar: vi.fn(async () => {
        throw new ApiError("not_found", { status: 404 });
      }),
    });

    await expect(removeServerAvatar(factory(client))).resolves.toBeUndefined();
  });
});

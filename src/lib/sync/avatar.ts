/**
 * Phase 4: server avatars.
 *
 * Local mode keeps §7.9's data URL. In server mode the image is uploaded
 * (`PUT /api/v1/avatar`) and the profile stores `server:<avatarVersion>`,
 * which every device resolves back into a blob URL.
 *
 * One avatar exists per account, so the cache holds exactly the current
 * version: a new version replaces it and revokes the old object URL, which is
 * the brief's "cache per version, and revoke old object URLs".
 */
import { resizeImageToBlob } from "../image";
import { getAuthToken, getServerUrl } from "../meta";
import {
  AVATAR_CONTENT_TYPES,
  AVATAR_MAX_BYTES,
  type AvatarContentType,
} from "./apiTypes";
import {
  ApiError,
  createServerClient,
  normaliseServerUrl,
  type ServerClient,
} from "./serverClient";

/** The prefix stored in `profiles.avatar_url` (never a bare URL). */
export const SERVER_AVATAR_PREFIX = "server:";

/** True when `src` is a `server:<version>` reference rather than image data. */
export function isServerAvatar(src: string | null | undefined): boolean {
  return typeof src === "string" && src.startsWith(SERVER_AVATAR_PREFIX);
}

/** The `profiles.avatar_url` value for an uploaded avatar version. */
export function serverAvatarUrl(version: number): string {
  return `${SERVER_AVATAR_PREFIX}${Math.trunc(version)}`;
}

/** The version in a `server:<version>` reference, or null for anything else. */
export function serverAvatarVersion(src: string | null | undefined): number | null {
  if (typeof src !== "string" || !isServerAvatar(src)) return null;
  const version = Number.parseInt(src.slice(SERVER_AVATAR_PREFIX.length), 10);
  return Number.isFinite(version) ? version : null;
}

/** Builds the client for a saved address; tests pass a fake. */
export type ServerClientFactory = (baseUrl: string) => ServerClient;

export const defaultClientFactory: ServerClientFactory = (baseUrl) =>
  createServerClient({ baseUrl, getToken: getAuthToken });

async function requireClient(createClient: ServerClientFactory): Promise<ServerClient> {
  const baseUrl = await getServerUrl();
  if (!baseUrl) throw new Error("Connect to your home server first");
  return createClient(normaliseServerUrl(baseUrl));
}

interface CacheEntry {
  version: number;
  url: string;
}

let cache: CacheEntry | null = null;

/**
 * The object URL for a `server:` avatar, or null when `src` is not one.
 *
 * A fetch failure throws; the caller keeps whatever it was showing (an error
 * here must not replace a working avatar with a blank).
 */
export async function getServerAvatarObjectUrl(
  src: string | null,
  createClient: ServerClientFactory = defaultClientFactory,
): Promise<string | null> {
  const version = serverAvatarVersion(src);
  if (version === null) return null;
  if (cache?.version === version) return cache.url;

  const client = await requireClient(createClient);
  const blob = await client.getAvatar();
  const url = URL.createObjectURL(blob);

  // Replace the old version only after the new one is in hand, so a failed
  // fetch never leaves the app with no avatar at all.
  if (cache) URL.revokeObjectURL(cache.url);
  cache = { version, url };
  return url;
}

/** Revoke everything. Called on sign-out, so no blob URL outlives the session. */
export function resetServerAvatarCache(): void {
  if (!cache) return;
  URL.revokeObjectURL(cache.url);
  cache = null;
}

/**
 * Resize and upload a new avatar, returning its version.
 *
 * The brief allows only ≤ 2 MB and the contract's three image types; the
 * client-side resize already makes the file small, but both are enforced here
 * so an unexpected file fails before it leaves the device.
 */
export async function uploadServerAvatar(
  file: File,
  createClient: ServerClientFactory = defaultClientFactory,
): Promise<number> {
  if (!(AVATAR_CONTENT_TYPES as readonly string[]).includes(file.type)) {
    throw new Error("Choose a JPEG, PNG or WebP image");
  }
  if (file.size > AVATAR_MAX_BYTES) {
    throw new Error("That image is too large (max 2 MB)");
  }

  const blob = await resizeImageToBlob(file);
  // The resize always produces PNG, which the contract allows.
  const contentType: AvatarContentType = "image/png";

  const client = await requireClient(createClient);
  const { avatarVersion } = await client.uploadAvatar(blob, contentType);
  return avatarVersion;
}

/** Delete the avatar on the server, then forget the cached object URL. */
export async function removeServerAvatar(
  createClient: ServerClientFactory = defaultClientFactory,
): Promise<void> {
  const client = await requireClient(createClient);
  try {
    await client.deleteAvatar();
  } catch (error) {
    // A 404 means another device already deleted it; the local row still clears.
    if (!(error instanceof ApiError && error.kind === "not_found")) throw error;
  }
  resetServerAvatarCache();
}

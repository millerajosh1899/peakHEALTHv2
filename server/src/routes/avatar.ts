import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../http.ts";
import { HttpError, readBody, sendJson, sendNoContent } from "../http.ts";
import { requireUser, type AuthUser } from "../auth.ts";

/** Contract §2.4. */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const EXTENSIONS = ["jpg", "png", "webp"] as const;
type AvatarExtension = (typeof EXTENSIONS)[number];

const CONTENT_TYPE_BY_EXTENSION: Record<AvatarExtension, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Trust the bytes, not the header: the first few bytes identify the format. */
export function detectImageExtension(bytes: Buffer): AvatarExtension | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

function avatarPath(app: App, userId: string, extension: AvatarExtension): string {
  return join(app.config.avatarDir, `${userId}.${extension}`);
}

async function removeStoredAvatar(app: App, userId: string): Promise<void> {
  await Promise.all(
    EXTENSIONS.map(async (extension) => {
      try {
        await unlink(avatarPath(app, userId, extension));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }),
  );
}

/** Point `profiles.avatar_url` at the new version on every device. */
async function updateProfileAvatarUrl(
  app: App,
  userId: string,
  avatarUrl: string | null,
): Promise<void> {
  await app.api.query(
    `UPDATE profiles
        SET avatar_url = $2,
            updated_at = NOW(),
            sync_seq = nextval('sync_seq_seq')
      WHERE user_id = $1`,
    [userId, avatarUrl],
  );
}

export async function handleAvatar(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const user: AuthUser = auth.user;

  if (method === "GET") {
    const { rows } = await app.api.query<{ avatar_ext: string | null }>(
      "SELECT avatar_ext FROM users WHERE id = $1",
      [user.id],
    );
    const extension = rows[0]?.avatar_ext as AvatarExtension | null | undefined;
    if (!extension || !EXTENSIONS.includes(extension)) throw new HttpError(404, "not_found");

    let bytes: Buffer;
    try {
      bytes = await readFile(avatarPath(app, user.id, extension));
    } catch {
      throw new HttpError(404, "not_found");
    }

    res.writeHead(200, {
      "content-type": CONTENT_TYPE_BY_EXTENSION[extension],
      "content-length": bytes.length,
      "cache-control": "no-store",
      vary: "Origin",
    });
    res.end(bytes);
    return;
  }

  if (method === "DELETE") {
    await removeStoredAvatar(app, user.id);
    await app.api.query(
      "UPDATE users SET avatar_ext = NULL, avatar_version = NULL WHERE id = $1",
      [user.id],
    );
    await updateProfileAvatarUrl(app, user.id, null);
    sendNoContent(req, res);
    return;
  }

  const contentType = String(req.headers["content-type"] ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!contentType || !ALLOWED_CONTENT_TYPES.has(contentType)) {
    throw new HttpError(400, "bad_image");
  }

  const bytes = await readBody(req, AVATAR_MAX_BYTES);
  if (bytes.length === 0) throw new HttpError(400, "bad_image");
  const extension = detectImageExtension(bytes);
  if (!extension) throw new HttpError(400, "bad_image");

  await mkdir(app.config.avatarDir, { recursive: true });
  const target = avatarPath(app, user.id, extension);
  const temporary = `${target}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, target);
  // An upload may switch format (png -> jpg); the old file must not linger.
  await Promise.all(
    EXTENSIONS.filter((candidate) => candidate !== extension).map(async (candidate) => {
      try {
        await unlink(avatarPath(app, user.id, candidate));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }),
  );

  const avatarVersion = Date.now();
  await app.api.query(
    "UPDATE users SET avatar_ext = $2, avatar_version = $3 WHERE id = $1",
    [user.id, extension, avatarVersion],
  );
  await updateProfileAvatarUrl(app, user.id, `server:${avatarVersion}`);

  sendJson(req, res, 200, { avatarVersion });
}

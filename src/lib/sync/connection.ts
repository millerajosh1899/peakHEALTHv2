/**
 * Phase 4: the Server connection — test it, save it, forget it, sign in and
 * out, and move this device's library onto the signed-in account.
 *
 * The address is only ever read from and written to `meta` (§2, AD-4): nothing
 * here hard-codes a host, a domain or a port.
 *
 * Every function accepts a client factory so a test can drive it with a fake,
 * exactly like the sync engine's `getClient`. The app omits it.
 */
import type { Table } from "dexie";
import { clearUserData } from "@/features/data-management/repo";
import { SYNCED_TABLE_NAMES, db } from "../db";
import { LOCAL_USER_ID } from "../ids";
import {
  META_KEYS,
  clearNeedsServerSetup,
  deleteMeta,
  getAuthToken,
  getAuthUser,
  getServerUrl,
  setAuthToken,
  setAuthUser,
  setPullCursor,
  setServerUrl,
} from "../meta";
import type { ServerUser } from "./apiTypes";
import { resetServerAvatarCache } from "./avatar";
import { enqueueOutbox, setStorageMode } from "./outbox";
import {
  ApiError,
  createServerClient,
  isAllowedServerUrl,
  normaliseServerUrl,
  type ApiErrorKind,
  type ServerClient,
} from "./serverClient";

/** Builds the client for an address; tests pass a fake. */
export type ServerClientFactory = (baseUrl: string) => ServerClient;

/** The real client: the token comes from `meta`, so nothing is hard-coded. */
export const defaultClientFactory: ServerClientFactory = (baseUrl) =>
  createServerClient({ baseUrl, getToken: getAuthToken });

/** What "Test connection" found (§7.9). */
export type TestConnectionResult =
  | { kind: "ok"; version: string }
  | { kind: "db_down" }
  | { kind: "unreachable" }
  | { kind: "not_peakhealth" }
  | { kind: "invalid_url" };

/**
 * Call `GET /healthz` on the typed address without saving it or signing in.
 *
 * The mapping is the brief's four messages plus an invalid address: a reachable
 * host that is not this API (404, a non-JSON 200, a plain 400) is "doesn't look
 * like a peakHEALTH server"; a refused connection or a timeout is "can't reach".
 */
export async function testConnection(
  rawUrl: string,
  { createClient = defaultClientFactory }: { createClient?: ServerClientFactory } = {},
): Promise<TestConnectionResult> {
  if (!isAllowedServerUrl(rawUrl)) return { kind: "invalid_url" };

  const client = createClient(normaliseServerUrl(rawUrl));
  try {
    const health = await client.health();
    return health.db ? { kind: "ok", version: health.version } : { kind: "db_down" };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === "not_peakhealth") return { kind: "not_peakhealth" };
    if (error.kind === "offline" || error.kind === "timeout") return { kind: "unreachable" };
    if (error.kind === "not_found" || error.kind === "bad_request") {
      return { kind: "not_peakhealth" };
    }
    return { kind: "unreachable" };
  }
}

export type SaveServerUrlResult = { ok: true; url: string } | { ok: false };

/** Trim and validate the typed address, then keep it on this device. */
export async function saveServerUrl(rawUrl: string): Promise<SaveServerUrlResult> {
  const url = normaliseServerUrl(rawUrl);
  if (!isAllowedServerUrl(url)) return { ok: false };
  await setServerUrl(url);
  return { ok: true, url };
}

/** Forget the saved address (and the user it belonged to). Data is untouched. */
export async function forgetServer(): Promise<void> {
  await setServerUrl(null);
  await setAuthUser(null);
}

/** The three states of the always-visible status line. */
export type ConnectionStatus =
  | { kind: "not_connected" }
  | { kind: "signed_out"; serverUrl: string; user: ServerUser | null }
  | { kind: "signed_in"; serverUrl: string; user: ServerUser };

/** Read the saved address, session and user. Never touches the network. */
export async function readConnectionStatus(): Promise<ConnectionStatus> {
  const serverUrl = await getServerUrl();
  if (!serverUrl) return { kind: "not_connected" };

  const token = await getAuthToken();
  const user = await getAuthUser();
  if (token && user) return { kind: "signed_in", serverUrl, user };
  return { kind: "signed_out", serverUrl, user };
}

export interface SignInInput {
  serverUrl: string;
  username: string;
  password: string;
}

/** The sign-in outcome: done, needs confirmation, or why it failed. */
export type SignInOutcome =
  | { kind: "signed_in"; user: ServerUser; movedRows: number }
  | { kind: "confirm_move"; user: ServerUser; foreignRows: number }
  | { kind: "failed"; error: ApiErrorKind; status?: number };

interface SyncedRow {
  id: string;
  user_id: string;
}

/**
 * The first `user_id` on this device that belongs to neither this device
 * (`'local'`) nor the account signing in, plus how many rows carry it.
 */
async function findForeignData(
  userId: string,
): Promise<{ rows: number; otherUserId: string } | null> {
  let rows = 0;
  let otherUserId: string | null = null;

  for (const name of SYNCED_TABLE_NAMES) {
    const table = db.table(name) as unknown as Table<SyncedRow, string>;
    const stored = await table.toArray();
    for (const row of stored) {
      if (row.user_id === LOCAL_USER_ID || row.user_id === userId) continue;
      rows += 1;
      otherUserId ??= row.user_id;
    }
  }

  return otherUserId === null ? null : { rows, otherUserId };
}

/**
 * Adopt the account: in one Dexie transaction, rewrite every synced row's
 * `user_id` and queue every row for upload.
 *
 * The mode flips **first** inside the transaction: `enqueueOutbox` refuses to
 * queue in local mode (D-11), so queueing first would silently do nothing.
 * The pull cursor restarts at 0 so the new server's history comes down.
 */
async function adoptAccount(userId: string): Promise<number> {
  let movedRows = 0;

  await db.transaction(
    "rw",
    [...SYNCED_TABLE_NAMES.map((name) => db.table(name)), db.outbox, db.meta],
    async () => {
      await setStorageMode("server");
      await setPullCursor(0);

      for (const name of SYNCED_TABLE_NAMES) {
        const table = db.table(name) as unknown as Table<SyncedRow, string>;
        const stored = await table.toArray();

        for (const row of stored) {
          const next = { ...row, user_id: userId };
          await table.put(next);
          await enqueueOutbox(name, next.id, "put", next);
          movedRows += 1;
        }
      }
    },
  );

  return movedRows;
}

/**
 * Sign in.
 *
 * The answer, address and user are stored before the data question, exactly as
 * the brief orders it; nothing is moved until {@link confirmMoveToAccount}.
 */
export async function signIn(
  input: SignInInput,
  { createClient = defaultClientFactory }: { createClient?: ServerClientFactory } = {},
): Promise<SignInOutcome> {
  const url = normaliseServerUrl(input.serverUrl);
  if (!isAllowedServerUrl(url)) return { kind: "failed", error: "bad_request" };

  let token: string;
  let user: ServerUser;
  try {
    const response = await createClient(url).login(input.username, input.password);
    token = response.token;
    user = response.user;
  } catch (error) {
    if (error instanceof ApiError) {
      return { kind: "failed", error: error.kind, status: error.status };
    }
    throw error;
  }

  await setServerUrl(url);
  await setAuthToken(token);
  await setAuthUser(user);
  await clearNeedsServerSetup();

  const foreign = await findForeignData(user.id);
  if (foreign) {
    return { kind: "confirm_move", user, foreignRows: foreign.rows };
  }

  const movedRows = await adoptAccount(user.id);
  return { kind: "signed_in", user, movedRows };
}

/** "Move it to <user>?" — yes: adopt the account now and upload everything. */
export async function confirmMoveToAccount(user: ServerUser): Promise<number> {
  return adoptAccount(user.id);
}

/**
 * "Move it to <user>?" — no: sign back out, keep every row, stay local.
 *
 * `authUser` is cleared too, so the status returns to "not connected" instead
 * of claiming a sign-in that was abandoned.
 */
export async function cancelMoveToAccount(
  { createClient = defaultClientFactory }: { createClient?: ServerClientFactory } = {},
): Promise<void> {
  const serverUrl = await getServerUrl();
  if (serverUrl) {
    try {
      await createClient(serverUrl).logout();
    } catch {
      // The brief ignores network errors here: the session is over regardless.
    }
  }
  await setAuthToken(null);
  await setAuthUser(null);
}

/**
 * Sign out (§7.9), keeping this device's rows unless `eraseData` is set.
 *
 * The token, the user, the pull cursor and the avatar cache all go, and the
 * mode returns to local. "Also erase workout data on this device" is a second
 * confirmation in the UI, so `eraseData` only ever arrives from that.
 */
export async function signOut(
  { eraseData }: { eraseData: boolean },
  { createClient = defaultClientFactory }: { createClient?: ServerClientFactory } = {},
): Promise<void> {
  const serverUrl = await getServerUrl();
  if (serverUrl) {
    try {
      await createClient(serverUrl).logout();
    } catch {
      // A server that cannot be reached still signs this device out.
    }
  }

  await setAuthToken(null);
  await setAuthUser(null);
  await deleteMeta(META_KEYS.pullCursor);
  await setStorageMode("local");
  resetServerAvatarCache();

  if (eraseData) await clearUserData();
}

/** Dismiss the one-time "cloud sync has moved" banner without signing in. */
export async function dismissServerSetupBanner(): Promise<void> {
  await clearNeedsServerSetup();
}

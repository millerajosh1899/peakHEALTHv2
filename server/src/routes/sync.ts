import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../http.ts";
import { HttpError, readJson, sendJson } from "../http.ts";
import { requireUser } from "../auth.ts";
import { buildPullPage, parseCursor, parseLimit, type SeqEntry } from "../pull.ts";
import { parsePushBody, rejectionReason, rowValues, serialiseRow } from "../rows.ts";
import { SYNC_TABLES, readableColumns, type SyncTable } from "../schema.ts";

interface RejectedChange {
  id: string;
  table: string;
  reason: string;
}

/** A `23505` message per table, so a duplicate reads as a duplicate. */
function duplicateReason(
  table: SyncTable,
  row: Record<string, unknown>,
  error: unknown,
): string {
  const name = String(row.name ?? "");
  switch (table) {
    case "gyms":
      return `A gym named "${name}" already exists.`;
    case "muscle_groups":
      return `A muscle group named "${name}" already exists.`;
    case "set_types":
      return `A rep type named "${name}" already exists.`;
    case "equipment":
      return `Equipment named "${name}" already exists.`;
    case "plates":
      return `A plate of ${String(row.weight ?? "")} ${String(row.unit ?? "")} already exists.`;
    case "profiles":
      return "This account already has a profile.";
    default:
      return rejectionReason(error);
  }
}

export async function handlePush(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const changes = parsePushBody(await readJson(req));
  const nowIso = new Date().toISOString();

  const accepted: string[] = [];
  const stale: string[] = [];
  const rejected: RejectedChange[] = [];

  for (const change of changes) {
    const { table } = change;
    const id = String(change.row.id);
    const incomingUpdatedAt = new Date(String(change.row.updated_at));
    const { columns, values } = rowValues(table, change.row, auth.user.id, nowIso);

    // Everything below is one row at a time: a bad row is rejected without
    // rolling back the rows around it, which is what the three result arrays
    // are for.
    try {
      const existing = await app.api.query<{ user_id: string; updated_at: Date }>(
        `SELECT user_id, updated_at FROM ${table} WHERE id = $1`,
        [id],
      );
      const current = existing.rows[0];

      if (!current) {
        const placeholders = columns.map((_column, index) => `$${index + 1}`).join(", ");
        await app.api.query(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`,
          values,
        );
        accepted.push(id);
        continue;
      }

      if (current.user_id !== auth.user.id) {
        rejected.push({ id, table, reason: "This row belongs to another user." });
        continue;
      }

      // Last-write-wins on `updated_at`; ties are accepted (newer or equal wins).
      if (new Date(current.updated_at).getTime() > incomingUpdatedAt.getTime()) {
        stale.push(id);
        continue;
      }

      const idIndex = columns.indexOf("id");
      const updateColumns = columns.filter((column) => column !== "id");
      const updateValues = values.filter((_value, index) => index !== idIndex);
      const assignments = updateColumns.map(
        (column, index) => `${column} = $${index + 2}`,
      );
      assignments.push("sync_seq = nextval('sync_seq_seq')");

      await app.api.query(
        `UPDATE ${table} SET ${assignments.join(", ")}
          WHERE id = $1 AND user_id = $${updateValues.length + 2}`,
        [id, ...updateValues, auth.user.id],
      );
      accepted.push(id);
    } catch (error) {
      const reason =
        (error as { code?: string }).code === "23505"
          ? duplicateReason(table, change.row, error)
          : rejectionReason(error);
      rejected.push({ id, table, reason });
    }
  }

  sendJson(req, res, 200, { accepted, stale, rejected });
}

export async function handlePull(
  app: App,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const auth = await requireUser(app.api, req);
  const cursor = parseCursor(url.searchParams.get("cursor"));
  const limit = parseLimit(url.searchParams.get("limit"));

  // Every table is asked for one extra row, so `hasMore` is exact rather than
  // guessed from a page that happens to be full.
  const batches = await Promise.all(
    SYNC_TABLES.map(async (table: SyncTable) => {
      const columns = readableColumns(table).join(", ");
      const { rows } = await app.api.query<Record<string, unknown> & { sync_seq: string }>(
        `SELECT ${columns}, sync_seq FROM ${table}
          WHERE user_id = $1 AND sync_seq > $2
          ORDER BY sync_seq ASC LIMIT $3`,
        [auth.user.id, cursor, limit + 1],
      );
      return rows.map<SeqEntry>((row) => ({
        seq: Number(row.sync_seq),
        table,
        row: serialiseRow(table, row),
      }));
    }),
  );

  const page = buildPullPage(batches.flat(), cursor, limit);
  if (page.changes.length === 0 && cursor === 0) {
    // Nothing synced yet is a valid empty page, not an error.
    sendJson(req, res, 200, page);
    return;
  }
  sendJson(req, res, 200, page);
}

/** Guard against an accidental route match with the wrong method. */
export function methodNotAllowed(): never {
  throw new HttpError(405, "method_not_allowed");
}

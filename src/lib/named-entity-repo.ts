/**
 * Five entities (gyms, muscle groups, equipment, plates, set types) share one
 * CRUD shape: list alphabetically, find-or-create by case-insensitive name,
 * rename, soft-delete. Writing that five times would be copy-paste, so it is
 * written once here and each feature's `repo.ts` composes it.
 *
 * These are repositories, not UI state: every function writes Dexie and queues
 * the outbox entry (AD-4).
 */
import type { Table } from "dexie";
import type { BaseRow } from "./db-types";
import { db } from "./db";
import { getLive, listLive, putRow, softDeleteRowById } from "./repo";
import { newRow } from "./row";
import { nameEquals, sortByName } from "./sort";

export interface NamedRow extends BaseRow {
  name: string;
}

export interface NamedEntityRepo<T extends NamedRow> {
  list: () => Promise<T[]>;
  get: (id: string) => Promise<T | undefined>;
  /** Throws when a live row already uses this name (case-insensitive). */
  create: (name: string) => Promise<T>;
  rename: (id: string, name: string) => Promise<T | undefined>;
  remove: (id: string) => Promise<void>;
  /** Find-or-create, used by the importers (§9) and the seed. */
  ensure: (name: string) => Promise<T>;
}

export function createNamedEntityRepo<T extends NamedRow>(options: {
  table: Table<T, string>;
  tableName: string;
  /** Build the entity-specific fields for a new row. */
  build: (name: string) => Omit<T, keyof BaseRow | "name">;
}): NamedEntityRepo<T> {
  const { table, tableName, build } = options;

  const list = async (): Promise<T[]> =>
    sortByName(await listLive(table), (row) => row.name);

  const findByName = async (name: string): Promise<T | undefined> => {
    const rows = await listLive(table);
    return rows.find((row) => nameEquals(row.name, name));
  };

  const create = async (name: string): Promise<T> => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Name is required");
    if (await findByName(trimmed)) {
      throw new Error(`"${trimmed}" already exists`);
    }
    const row = { ...newRow(), name: trimmed, ...build(trimmed) } as T;
    return putRow(table, tableName, row);
  };

  const rename = async (id: string, name: string): Promise<T | undefined> => {
    const current = await getLive(table, id);
    if (!current) return undefined;
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Name is required");
    const clash = await findByName(trimmed);
    if (clash && clash.id !== id) {
      throw new Error(`"${trimmed}" already exists`);
    }
    return putRow(table, tableName, { ...current, name: trimmed });
  };

  const remove = async (id: string): Promise<void> => {
    await softDeleteRowById(table, tableName, id);
  };

  const ensure = async (name: string): Promise<T> => {
    const existing = await findByName(name);
    return existing ?? create(name);
  };

  return { list, get: (id) => getLive(table, id), create, rename, remove, ensure };
}

/** Convenience accessor so feature repos do not import `db` themselves. */
export function namedTable<T extends NamedRow>(name: string): Table<T, string> {
  return db.table(name) as Table<T, string>;
}

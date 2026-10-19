import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { getStorageMode, setStorageMode } from "./outbox";
import {
  clearSupabaseCredentials,
  getSupabaseCredentials,
  saveSupabaseCredentials,
} from "./supabase";

describe("supabase connection", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureSeeded();
  });

  it("defaults to local mode with no credentials", async () => {
    expect(await getStorageMode()).toBe("local");
    expect(await getSupabaseCredentials()).toBeNull();
  });

  it("round-trips credentials and storage mode", async () => {
    await saveSupabaseCredentials({ url: "https://abc.supabase.co", anonKey: "k" });
    await setStorageMode("supabase");

    expect(await getStorageMode()).toBe("supabase");
    expect(await getSupabaseCredentials()).toEqual({
      url: "https://abc.supabase.co",
      anonKey: "k",
    });
  });

  it("clears credentials", async () => {
    await saveSupabaseCredentials({ url: "u", anonKey: "k" });
    await clearSupabaseCredentials();

    expect(await getSupabaseCredentials()).toBeNull();
  });
});

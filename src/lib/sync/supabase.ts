/**
 * Supabase connection plumbing (§5, §7.9 Data Management).
 *
 * Credentials are stored in the local `meta` table — never hard-coded — so a
 * user points the app at their own project from Settings. The **anon** key is
 * public by design and safe to ship; the secret `service_role` key must never
 * be entered here (and the client never uses it).
 *
 * This module only manages the connection. The actual data sync (the
 * outbox flush/retry loop) is a later phase and will build its client from
 * {@link getSupabaseClient}.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { deleteMeta, getMeta, setMeta } from "@/lib/meta";

const URL_KEY = "supabaseUrl";
const ANON_KEY_KEY = "supabaseAnonKey";

export interface SupabaseCredentials {
  url: string;
  anonKey: string;
}

export async function getSupabaseCredentials(): Promise<SupabaseCredentials | null> {
  const [url, anonKey] = await Promise.all([getMeta(URL_KEY), getMeta(ANON_KEY_KEY)]);
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export async function saveSupabaseCredentials(credentials: SupabaseCredentials): Promise<void> {
  await Promise.all([
    setMeta(URL_KEY, credentials.url),
    setMeta(ANON_KEY_KEY, credentials.anonKey),
  ]);
}

export async function clearSupabaseCredentials(): Promise<void> {
  await Promise.all([deleteMeta(URL_KEY), deleteMeta(ANON_KEY_KEY)]);
}

/** Build a Supabase client from stored credentials, or null when unconfigured. */
export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const credentials = await getSupabaseCredentials();
  if (!credentials) return null;
  return createClient(credentials.url, credentials.anonKey, {
    auth: { persistSession: false },
  });
}

export interface ConnectionTestResult {
  ok: boolean;
  error?: string;
}

/**
 * Validate a URL + anon key against the project: GET the GoTrue health
 * endpoint, which accepts the anon key and returns 200 when it is valid.
 *
 * Deliberately not the PostgREST root (`/rest/v1/`): that endpoint now rejects
 * the anon key with "service_role required", so it can no longer validate a
 * user's public key.
 */
export async function testSupabaseConnection(
  credentials: SupabaseCredentials,
): Promise<ConnectionTestResult> {
  const url = credentials.url.trim().replace(/\/+$/, "");
  const key = credentials.anonKey.trim();
  try {
    const response = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (response.ok) return { ok: true };
    if (response.status === 401) return { ok: false, error: "The API key was rejected (401)." };
    return {
      ok: false,
      error: `Unexpected response (${response.status}). Check the project URL.`,
    };
  } catch {
    return { ok: false, error: "Could not reach the project. Check the URL and your connection." };
  }
}

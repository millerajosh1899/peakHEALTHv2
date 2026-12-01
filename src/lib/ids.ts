/**
 * AD-9: every row id is a UUID v4 generated on the client, so rows created
 * offline can never collide when they are later pushed to the server.
 */

/**
 * Generate a UUID v4.
 *
 * `crypto.randomUUID()` requires a secure context (https or localhost), which
 * a PWA always satisfies, but tests and non-secure previews may not. The
 * fallback builds a spec-correct v4 from `crypto.getRandomValues`.
 */
export function newId(): string {
  const cryptoObj = globalThis.crypto;
  if (typeof cryptoObj?.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  cryptoObj.getRandomValues(bytes);
  // Set the version (4) and variant (10xx) bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

/** The sentinel `user_id` used until the user signs in to a server (AD-1). */
export const LOCAL_USER_ID = "local";

/** True when a string looks like a UUID. Used by the v1 importers (AD-9). */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

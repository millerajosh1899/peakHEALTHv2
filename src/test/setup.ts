/**
 * Vitest global setup.
 *
 * `fake-indexeddb/auto` installs a spec-compliant IndexedDB implementation on
 * `globalThis`, which is what Dexie needs to run under Node during tests.
 */
import "fake-indexeddb/auto";

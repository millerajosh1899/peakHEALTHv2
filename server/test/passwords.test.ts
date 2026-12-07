import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hashPassword,
  hashToken,
  newSessionToken,
  secretEquals,
  verifyPassword,
} from "../src/passwords.ts";

test("hash format is scrypt$salt$hash and verifies", () => {
  const stored = hashPassword("correct horse battery staple");
  assert.match(stored, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(verifyPassword("correct horse battery staple", stored), true);
  assert.equal(verifyPassword("wrong password", stored), false);
});

test("the same password hashes differently every time", () => {
  assert.notEqual(hashPassword("same"), hashPassword("same"));
});

test("malformed stored hashes are rejected rather than thrown", () => {
  assert.equal(verifyPassword("x", ""), false);
  assert.equal(verifyPassword("x", "bcrypt$abc$def"), false);
  assert.equal(verifyPassword("x", "scrypt$only-two"), false);
});

test("session tokens are random and stored as a stable hash", () => {
  const token = newSessionToken();
  assert.ok(token.length >= 40);
  assert.notEqual(token, newSessionToken());
  assert.match(hashToken(token), /^[0-9a-f]{64}$/);
  assert.equal(hashToken(token), hashToken(token));
});

test("secretEquals only matches the exact configured secret", () => {
  assert.equal(secretEquals("abc", "abc"), true);
  assert.equal(secretEquals("abc", "abd"), false);
  assert.equal(secretEquals("", "abc"), false);
  assert.equal(secretEquals("abc", ""), false);
});

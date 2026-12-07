import assert from "node:assert/strict";
import { test } from "node:test";
import { isOriginAllowed } from "../src/http.ts";
import { detectImageExtension } from "../src/routes/avatar.ts";

const allowed = ["https://peakhealth.netlify.app", "http://localhost:3000"];

test("CORS matches whole origins only", () => {
  assert.equal(isOriginAllowed("http://localhost:3000", allowed), true);
  assert.equal(isOriginAllowed("https://peakhealth.netlify.app", allowed), true);
  assert.equal(isOriginAllowed("http://localhost:3001", allowed), false);
  assert.equal(isOriginAllowed("http://localhost:3000.evil.test", allowed), false);
  assert.equal(isOriginAllowed(undefined, allowed), false);
});

test("avatar format is detected from the bytes", () => {
  assert.equal(detectImageExtension(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "jpg");
  assert.equal(
    detectImageExtension(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    "png",
  );
  const webp = Buffer.concat([
    Buffer.from("RIFF", "ascii"),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from("WEBP", "ascii"),
  ]);
  assert.equal(detectImageExtension(webp), "webp");
  assert.equal(detectImageExtension(Buffer.from("not an image")), null);
  assert.equal(detectImageExtension(Buffer.alloc(0)), null);
});

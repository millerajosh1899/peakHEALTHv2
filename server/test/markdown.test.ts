import assert from "node:assert/strict";
import { test } from "node:test";
import { stripMarkdown } from "../src/markdown.ts";

test("leaves plain text alone", () => {
  const text = "Add one rep on your top set before adding weight.\n\nSleep 7+ hours.";
  assert.equal(stripMarkdown(text), text);
});

test("removes headings, bold, italics and inline code", () => {
  assert.equal(stripMarkdown("## Plan\nUse **5x5** and `RPE 8`"), "Plan\nUse 5x5 and RPE 8");
  assert.equal(stripMarkdown("That is *plenty* of volume."), "That is plenty of volume.");
  assert.equal(stripMarkdown("Keep __tight__ form."), "Keep tight form.");
});

test("keeps fenced code content but drops the fences", () => {
  assert.equal(
    stripMarkdown("Try:\n```text\n3 x 8 @ 135 lb\n```\nThen rest."),
    "Try:\n3 x 8 @ 135 lb\nThen rest.",
  );
});

test("turns links into their text and images into their alt text", () => {
  assert.equal(
    stripMarkdown("See [the log](https://example.com/log) and ![chart](x.png)."),
    "See the log and chart.",
  );
});

test("strips bullets, numbers, quotes and horizontal rules", () => {
  const input = "> Note:\n\n- one\n- two\n\n1. first\n2. second\n\n---";
  assert.equal(stripMarkdown(input), "Note:\n\none\ntwo\n\nfirst\nsecond");
});

test("flattens a markdown table into one line per row", () => {
  const input = "| Set | Weight |\n| --- | --- |\n| 1 | 135 |";
  assert.equal(stripMarkdown(input), "Set — Weight\n1 — 135");
});

test("collapses runs of blank lines and trims", () => {
  assert.equal(stripMarkdown("\n\nA\n\n\n\nB\n\n"), "A\n\nB");
});

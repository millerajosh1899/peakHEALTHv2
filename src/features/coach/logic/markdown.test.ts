import { describe, expect, it } from "vitest";
import { parseInline, parseRichText } from "./markdown";

describe("parseInline", () => {
  it("splits bold and inline code out of plain text", () => {
    expect(parseInline("Add **5 lbs** to `squat`.")).toEqual([
      { type: "text", text: "Add " },
      { type: "strong", text: "5 lbs" },
      { type: "text", text: " to " },
      { type: "code", text: "squat" },
      { type: "text", text: "." },
    ]);
  });

  it("leaves text with no markup as a single span", () => {
    expect(parseInline("Solid session.")).toEqual([
      { type: "text", text: "Solid session." },
    ]);
  });
});

describe("parseRichText", () => {
  it("reads headings, paragraphs, bullets and numbered lists", () => {
    const blocks = parseRichText(
      ["## Volume", "You are up 12%.", "- Squat 135", "- Bench 95"].join("\n"),
    );

    expect(blocks).toEqual([
      { type: "heading", level: 2, spans: [{ type: "text", text: "Volume" }] },
      { type: "paragraph", spans: [{ type: "text", text: "You are up 12%." }] },
      {
        type: "bullets",
        items: [
          [{ type: "text", text: "Squat 135" }],
          [{ type: "text", text: "Bench 95" }],
        ],
      },
    ]);

    expect(parseRichText("1. Warm up\n2. Work sets")[0]).toEqual({
      type: "numbered",
      items: [
        [{ type: "text", text: "Warm up" }],
        [{ type: "text", text: "Work sets" }],
      ],
    });
  });

  it("keeps blank lines as paragraph breaks", () => {
    expect(parseRichText("**Bold**\n\nLine two")).toHaveLength(2);
  });

  it("keeps text it does not understand literal", () => {
    expect(parseRichText("rest 2.5 min at 135.5 lb")).toEqual([
      { type: "paragraph", spans: [{ type: "text", text: "rest 2.5 min at 135.5 lb" }] },
    ]);
  });
});

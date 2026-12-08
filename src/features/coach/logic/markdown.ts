/**
 * The coach answers in light markdown: short headings, `-` bullets, `1.` lists,
 * `**bold**` and inline `code`. The app has no markdown dependency and the
 * answers are plain text on the wire, so this turns that text into typed blocks
 * that `CoachMarkdown` renders with the app's own tokens.
 *
 * Deliberately small: anything it does not understand stays literal text, which
 * is safer than dropping a character or rendering HTML from a model's reply.
 */

export interface InlineSpan {
  type: "text" | "strong" | "code";
  text: string;
}

export type RichBlock =
  | { type: "heading"; level: 1 | 2 | 3; spans: InlineSpan[] }
  | { type: "paragraph"; spans: InlineSpan[] }
  | { type: "bullets"; items: InlineSpan[][] }
  | { type: "numbered"; items: InlineSpan[][] };

const HEADING = /^(#{1,3})\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*/g;

/** Split one line into text, `**bold**` and `` `code` `` spans. */
export function parseInline(source: string): InlineSpan[] {
  if (source.length === 0) return [];

  const spans: InlineSpan[] = [];
  let lastIndex = 0;

  for (const match of source.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      spans.push({ type: "text", text: source.slice(lastIndex, index) });
    }

    const code = match[1];
    const bold = match[2];
    if (code !== undefined) spans.push({ type: "code", text: code });
    else if (bold !== undefined) spans.push({ type: "strong", text: bold });

    lastIndex = index + match[0].length;
  }

  if (lastIndex < source.length) {
    spans.push({ type: "text", text: source.slice(lastIndex) });
  }

  return spans.length > 0 ? spans : [{ type: "text", text: source }];
}

/** Parse a whole answer into blocks, oldest line first. */
export function parseRichText(source: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let paragraph: string[] = [];
  let bullets: string[] = [];
  let numbered: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push({ type: "paragraph", spans: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };

  const flushBullets = () => {
    if (bullets.length === 0) return;
    blocks.push({ type: "bullets", items: bullets.map(parseInline) });
    bullets = [];
  };

  const flushNumbered = () => {
    if (numbered.length === 0) return;
    blocks.push({ type: "numbered", items: numbered.map(parseInline) });
    numbered = [];
  };

  const flushAll = () => {
    flushParagraph();
    flushBullets();
    flushNumbered();
  };

  for (const rawLine of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();

    if (line.trim().length === 0) {
      flushAll();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushAll();
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        spans: parseInline(heading[2].trim()),
      });
      continue;
    }

    const bullet = BULLET.exec(line);
    if (bullet) {
      flushParagraph();
      flushNumbered();
      bullets.push(bullet[1].trim());
      continue;
    }

    const numberedLine = NUMBERED.exec(line);
    if (numberedLine) {
      flushParagraph();
      flushBullets();
      numbered.push(numberedLine[1].trim());
      continue;
    }

    flushBullets();
    flushNumbered();
    paragraph.push(line.trim());
  }

  flushAll();
  return blocks;
}

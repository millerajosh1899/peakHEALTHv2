/**
 * Plain-text coach answers (contract §2.5: `answer` is plain text, no markdown).
 *
 * n8n's LLM node returns markdown, so the server strips it before storing or
 * returning anything. This is deliberately conservative: it removes syntax, not
 * meaning, and keeps the list text, numbers and emphasis words intact.
 */

function isTableRow(line: string): boolean {
  return /^[ \t]*\|.*\|[ \t]*$/.test(line);
}

function isTableSeparator(line: string): boolean {
  return /^[ \t]*\|?[ \t:|-]*-[ \t:|-]*\|[ \t:|-]*$/.test(line) && !/[a-z0-9]/i.test(line);
}

function tableRowToText(line: string): string {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join(" — ");
}

/** Flatten markdown tables line by line, dropping the `| --- |` separator. */
function flattenTables(text: string): string {
  const lines = text.split("\n");
  const output: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const next = lines[index + 1];
    if (isTableRow(line) && next !== undefined && isTableSeparator(next)) {
      output.push(tableRowToText(line));
      index += 1; // skip the separator row entirely
      continue;
    }
    output.push(isTableRow(line) ? tableRowToText(line) : line);
  }

  return output.join("\n");
}

export function stripMarkdown(input: string): string {
  let text = input.replace(/\r\n?/g, "\n");
  text = flattenTables(text);

  // Fenced code: keep the code, drop the fences and language tag.
  text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, (_match, code: string) =>
    code.replace(/\n+$/, ""),
  );
  // Inline code.
  text = text.replace(/`([^`]+)`/g, "$1");
  // Images then links: keep the alt/link text.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  // Headings, blockquotes.
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "");
  text = text.replace(/^[ \t]{0,3}>[ \t]?/gm, "");
  // Bold, italics, strikethrough.
  text = text.replace(/(\*\*|__)(.*?)\1/gs, "$2");
  text = text.replace(/(\*|_)(?=\S)([^*_]*?\S)\1/g, "$2");
  text = text.replace(/~~(.*?)~~/gs, "$1");
  // Bullets and ordered-list markers.
  text = text.replace(/^[ \t]{0,3}[-*+][ \t]+/gm, "");
  text = text.replace(/^[ \t]{0,3}\d+[.)][ \t]+/gm, "");
  // Horizontal rules.
  text = text.replace(/^[ \t]{0,3}(?:[-*_][ \t]*){3,}$/gm, "");
  // Backslash escapes.
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1");

  return text.replace(/\n{3,}/g, "\n\n").trim();
}

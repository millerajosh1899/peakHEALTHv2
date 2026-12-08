import { parseRichText, type InlineSpan, type RichBlock } from "../logic/markdown";

function Spans({ spans }: { spans: InlineSpan[] }) {
  return (
    <>
      {spans.map((span, index) => {
        if (span.type === "strong") {
          return (
            <strong key={index} className="font-semibold text-fg">
              {span.text}
            </strong>
          );
        }
        if (span.type === "code") {
          return (
            <code
              key={index}
              className="rounded bg-raised px-1 py-0.5 font-mono text-[0.85em]"
            >
              {span.text}
            </code>
          );
        }
        return <span key={index}>{span.text}</span>;
      })}
    </>
  );
}

function Block({ block }: { block: RichBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <p className="text-sm font-semibold tracking-wide text-fg">
          <Spans spans={block.spans} />
        </p>
      );
    case "bullets":
      return (
        <ul className="list-disc space-y-1 pl-5 marker:text-accent">
          {block.items.map((item, index) => (
            <li key={index}>
              <Spans spans={item} />
            </li>
          ))}
        </ul>
      );
    case "numbered":
      return (
        <ol className="list-decimal space-y-1 pl-5 marker:text-accent">
          {block.items.map((item, index) => (
            <li key={index}>
              <Spans spans={item} />
            </li>
          ))}
        </ol>
      );
    default:
      return (
        <p>
          <Spans spans={block.spans} />
        </p>
      );
  }
}

/**
 * A coach answer, formatted for reading: headings, spaced bullets, bold
 * highlights and monospace numbers, capped at a prose line length.
 */
export function CoachMarkdown({ text }: { text: string }) {
  const blocks = parseRichText(text);

  return (
    <div className="max-w-prose space-y-3 text-sm leading-relaxed text-muted">
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}

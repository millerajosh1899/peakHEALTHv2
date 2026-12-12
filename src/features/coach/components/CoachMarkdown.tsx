import { parseRichText, type InlineSpan, type RichBlock } from "../logic/markdown";

function Spans({ spans }: { spans: InlineSpan[] }) {
  return (
    <>
      {spans.map((span, index) => {
        if (span.type === "strong") {
          return (
            <strong key={index} className="font-medium text-fg">
              {span.text}
            </strong>
          );
        }
        if (span.type === "code") {
          return (
            <code
              key={index}
              className="tnum rounded-tag bg-raised px-1 py-0.5 font-mono text-[0.9em] text-fg"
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
        <p className="text-[15px] font-medium text-fg">
          <Spans spans={block.spans} />
        </p>
      );
    case "bullets":
      return (
        <ul className="list-disc space-y-1 pl-5 marker:text-muted">
          {block.items.map((item, index) => (
            <li key={index}>
              <Spans spans={item} />
            </li>
          ))}
        </ul>
      );
    case "numbered":
      return (
        <ol className="tnum list-decimal space-y-1 pl-5 marker:font-mono marker:text-muted">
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
 * highlights and monospace numbers.
 *
 * v5: 15px on a 1.6 line height, in a reading measure, and nothing bold-black.
 */
export function CoachMarkdown({ text }: { text: string }) {
  const blocks = parseRichText(text);

  return (
    <div className="max-w-[68ch] space-y-3 text-[15px] leading-[1.6] text-muted">
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}

// `text` column: the value as text (server text is never HTML). `mono` for codes; `copyable` adds a copy button;
// `limit` trims to N visible grapheme clusters with an ellipsis and wraps the truncated value in a tino-ui Tooltip.
// `description` is drawn by DataTable as the second line (Column.sub, see index.tsx).
import { CopyButton, cx, FOCUS_RING, Tooltip } from "../../tino-ui";
import { lowerFirst } from "../../i18n";
import type { TextColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/** Truncates text to at most `limit` visible grapheme clusters, appending "…" only when shortened. */
export function truncateGraphemes(text: string, limit: number | undefined): { display: string; truncated: boolean } {
  if (limit === undefined || limit < 1) return { display: text, truncated: false };
  const segments = graphemeSegmenter ? graphemeSegmenter.segment(text) : Array.from(text, (segment) => ({ segment }));
  let count = 0;
  let out = "";
  for (const { segment } of segments) {
    if (count === limit) {
      // No space before the ellipsis when the cut falls right after one.
      return { display: `${out.trimEnd()}\u2026`, truncated: true };
    }
    out += segment;
    count += 1;
  }
  return { display: text, truncated: false };
}

export function TextCell({ column, value, ctx }: CellProps<TextColumn>) {
  if (isEmpty(value)) return null;
  const text = String(value);
  const { display, truncated } = truncateGraphemes(text, column.limit);

  if (!truncated) {
    if (!column.copyable) return <>{text}</>;
    return (
      <span className="inline-flex max-w-full items-center gap-1.5">
        <span className="truncate">{text}</span>
        <CopyButton text={text} label={ctx.text.copyValue(lowerFirst(column.label, ctx.locale))} />
      </span>
    );
  }

  const content = (
    <Tooltip
      label={
        <span className="block max-w-[min(360px,calc(100vw-32px))] break-words whitespace-normal">{text}</span>
      }
    >
      <button
        type="button"
        tabIndex={0}
        aria-label={text}
        onClick={(e) => e.currentTarget.focus()}
        className={cx(
          "-my-1.5 inline min-w-0 max-w-full cursor-pointer rounded-sm border-0 bg-transparent px-0 py-1.5 text-left break-words underline decoration-line-strong decoration-dotted underline-offset-4 hover:decoration-ink-3",
          FOCUS_RING,
        )}
      >
        {display}
      </button>
    </Tooltip>
  );

  if (!column.copyable) return content;
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      {content}
      <CopyButton text={text} label={ctx.text.copyValue(lowerFirst(column.label, ctx.locale))} />
    </span>
  );
}

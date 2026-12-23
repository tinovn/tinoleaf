// `text` column: the value as text (server text is never HTML). `mono` for codes; `copyable` adds a copy button;
// `limit` trims to N visible grapheme clusters with an ellipsis and wraps the truncated value in a tino-ui Tooltip;
// `link` ("page" | "download") wraps the text in a plain `<a href>` in the ink colour, underlined on hover, with an icon
// only for downloads (bypassing the SPA router) when `row._urls[name]`
// passes `isSafeLinkUrl`; "external" opens another site (`isSafeExternalUrl`) in a new tab, with an icon and words for
// screen readers. `description` is drawn by DataTable as the second line (Column.sub, see index.tsx).
import { Download, ExternalLink } from "lucide-react";
import { CopyButton, cx, FOCUS_RING, Tooltip } from "../../tino-ui";
import { formatMonth } from "../../format";
import { lowerFirst } from "../../i18n";
import { isSafeExternalUrl, isSafeLinkUrl } from "../../router";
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

export function TextCell({ column, value, row, ctx }: CellProps<TextColumn>) {
  if (isEmpty(value)) return null;
  const text = column.month ? formatMonth(String(value), ctx.locale) : String(value);
  const { display, truncated } = truncateGraphemes(text, column.limit);
  const showTooltip = truncated && !column.masked;
  const rawUrl = column.link ? row._urls?.[column.name] : undefined;
  const external = column.link === "external";
  const href = (external ? isSafeExternalUrl(rawUrl) : isSafeLinkUrl(rawUrl)) ? rawUrl : undefined;

  if (href) {
    const anchor = (
      <a
        href={href}
        download={column.link === "download" || undefined}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        title={external && !showTooltip ? text : undefined}
        aria-label={showTooltip ? (external ? `${text} ${ctx.text.opensNewTab}` : text) : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cx(
          "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-sm font-medium text-ink underline-offset-2 hover:underline",
          FOCUS_RING,
        )}
      >
        <span className={cx("truncate", column.masked && "tabular-nums")}>{display}</span>
        {column.link === "download" && (
          <Download aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
        )}
        {external && (
          <>
            {" "}
            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
            <span className="sr-only">{ctx.text.opensNewTab}</span>
          </>
        )}
      </a>
    );
    const linked = showTooltip ? (
      <Tooltip
        label={
          <span className="block max-w-[min(360px,calc(100vw-32px))] break-words whitespace-normal">{text}</span>
        }
      >
        {anchor}
      </Tooltip>
    ) : (
      anchor
    );
    if (!column.copyable) return linked;
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {linked}
        <CopyButton text={text} label={ctx.text.copyValue(lowerFirst(column.label, ctx.locale))} />
      </span>
    );
  }

  if (!showTooltip) {
    if (!column.copyable) {
      return column.masked ? <span className="tabular-nums">{display}</span> : <>{display}</>;
    }
    return (
      <span className="inline-flex max-w-full items-center gap-1.5">
        <span className={cx("truncate", column.masked && "tabular-nums")}>{display}</span>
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

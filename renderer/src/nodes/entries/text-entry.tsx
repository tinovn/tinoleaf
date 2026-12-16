// `text` entry: read-only text with optional monospace font, copy button, safe native link (`page` | `download`)
// bypassing the SPA router, and muted placeholder when empty.
import { Download, Link } from "lucide-react";
import { CopyButton, cx, FOCUS_RING } from "../../tino-ui";
import { lowerFirst } from "../../i18n";
import { isSafeLinkUrl } from "../../router";
import type { TextEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function TextEntryView({ entry, value, ctx }: EntryProps<TextEntry>) {
  if (isEmpty(value)) return <EmptyValue placeholder={entry.placeholder} />;
  const text = String(value);
  const textClass = cx("min-w-0", entry.mono ? "font-mono text-[13px] break-all" : "break-words");
  const rawUrl = entry.link ? ctx.urls?.[entry.name] : undefined;
  const href = isSafeLinkUrl(rawUrl) ? rawUrl : undefined;
  const LinkIcon = entry.link === "download" ? Download : Link;

  const content = href ? (
    <a
      href={href}
      download={entry.link === "download" || undefined}
      className={cx(
        "inline-flex max-w-full items-center gap-1.5 rounded-sm text-brand-ink underline-offset-2 hover:underline",
        FOCUS_RING,
      )}
    >
      <span className={textClass}>{text}</span>
      <LinkIcon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />
    </a>
  ) : (
    <span className={textClass}>{text}</span>
  );

  if (!entry.copyable) return content;
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      {content}
      <CopyButton text={text} label={ctx.text.copyValue(lowerFirst(entry.label, ctx.locale))} />
    </span>
  );
}

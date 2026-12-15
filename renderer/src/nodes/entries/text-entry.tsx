// `text` entry: read-only text with optional monospace font, copy button, and muted placeholder when empty.
import { CopyButton, cx } from "../../tino-ui";
import { lowerFirst } from "../../i18n";
import type { TextEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function TextEntryView({ entry, value, ctx }: EntryProps<TextEntry>) {
  if (isEmpty(value)) return <EmptyValue placeholder={entry.placeholder} />;
  const text = String(value);
  const textClass = cx("min-w-0", entry.mono ? "font-mono text-[13px] break-all" : "break-words");
  if (!entry.copyable) return <span className={textClass}>{text}</span>;
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <span className={textClass}>{text}</span>
      <CopyButton text={text} label={ctx.text.copyValue(lowerFirst(entry.label, ctx.locale))} />
    </span>
  );
}

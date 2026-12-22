// `date` entry: YYYY-MM-DD or RFC 3339 timestamp formatted in the panel locale and time zone.
import { formatDate, formatDateTime } from "../../format";
import { formatLunarShort, lunarFromIsoValue } from "../../i18n/vi-lunar";
import type { DateEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function DateEntryView({ entry, value, ctx }: EntryProps<DateEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  if (typeof value !== "string") return <span className="tabular-nums">{String(value)}</span>;
  const text =
    entry.format === "datetime" ? formatDateTime(value, ctx.locale, ctx.timezone) : formatDate(value, ctx.locale);
  const lunar = entry.lunar ? lunarFromIsoValue(value, entry.format, ctx.timezone) : undefined;
  if (!lunar) {
    return (
      <time dateTime={value} className="tabular-nums">
        {text}
      </time>
    );
  }
  return (
    <span className="inline-flex flex-col gap-0.5 tabular-nums">
      <time dateTime={value}>{text}</time>
      <span className="text-xs text-ink-3">{formatLunarShort(lunar, ctx.locale)}</span>
    </span>
  );
}

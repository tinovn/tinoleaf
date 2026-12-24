// `date` entry: YYYY-MM-DD or RFC 3339 timestamp formatted in the panel locale and time zone.
import { formatDate, formatDateTime } from "../../format";
import { useLunar } from "../../i18n/use-lunar";
import type { DateEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function DateEntryView({ entry, value, ctx }: EntryProps<DateEntry>) {
  const calendar = useLunar(entry.lunar);
  if (isEmpty(value)) return <EmptyValue />;
  if (typeof value !== "string") return <span className="tabular-nums">{String(value)}</span>;
  const text =
    entry.format === "datetime"
      ? formatDateTime(value, ctx.locale, ctx.timezone, entry.part)
      : formatDate(value, ctx.locale);
  const lunar = calendar?.lunarFromIsoValue(value, entry.format, ctx.timezone);
  if (!calendar || !lunar) {
    // A time alone says its day on hover.
    const title = entry.part === "time" ? formatDateTime(value, ctx.locale, ctx.timezone) : undefined;
    return (
      <time dateTime={value} title={title} className="tabular-nums">
        {text}
      </time>
    );
  }
  return (
    <span className="inline-flex flex-col gap-0.5 tabular-nums">
      <time dateTime={value}>{text}</time>
      <span className="text-xs text-ink-3">{calendar.formatLunarShort(lunar, ctx.locale)}</span>
    </span>
  );
}

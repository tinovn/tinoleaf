// `date` entry: YYYY-MM-DD or RFC 3339 timestamp formatted in the panel locale and time zone.
import { formatDate, formatDateTime } from "../../format";
import type { DateEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function DateEntryView({ entry, value, ctx }: EntryProps<DateEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  if (typeof value !== "string") return <span className="tabular-nums">{String(value)}</span>;
  const text =
    entry.format === "datetime" ? formatDateTime(value, ctx.locale, ctx.timezone) : formatDate(value, ctx.locale);
  return (
    <time dateTime={value} className="tabular-nums">
      {text}
    </time>
  );
}

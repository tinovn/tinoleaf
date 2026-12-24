// `date` column: YYYY-MM-DD as 14/12/2026 (vi); `datetime` takes RFC 3339 and shows it in the panel time zone
// (14/12/2026 12:33), or only its `part`. The value as sent goes in <time dateTime>. A value that is not a string is shown as sent.
import { formatDate, formatDateTime } from "../../format";
import { useLunar } from "../../i18n/use-lunar";
import type { DateColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function DateCell({ column, value, ctx }: CellProps<DateColumn>) {
  const calendar = useLunar(column.lunar);
  if (isEmpty(value)) return null;
  if (typeof value !== "string") return <>{String(value)}</>;
  const text =
    column.format === "datetime"
      ? formatDateTime(value, ctx.locale, ctx.timezone, column.part)
      : formatDate(value, ctx.locale);
  const lunar = calendar?.lunarFromIsoValue(value, column.format, ctx.timezone);
  if (!calendar || !lunar) {
    // A time alone says its day on hover.
    const title = column.part === "time" ? formatDateTime(value, ctx.locale, ctx.timezone) : undefined;
    return (
      <time dateTime={value} title={title} className="tabular-nums">
        {text}
      </time>
    );
  }
  const sub = calendar.formatLunarShort(lunar, ctx.locale);
  if (ctx.density === "compact") {
    return (
      <time dateTime={value} title={sub} className="tabular-nums">
        {text}
      </time>
    );
  }
  return (
    <span className="inline-flex flex-col gap-0.5 tabular-nums">
      <time dateTime={value}>{text}</time>
      <span className="text-xs leading-tight font-normal text-ink-3">{sub}</span>
    </span>
  );
}

// `date` column: YYYY-MM-DD as 14/12/2026 (vi); `datetime` takes RFC 3339 and shows it in the panel time zone
// (14/12/2026 12:33). The value as sent goes in <time dateTime>. A value that is not a string is shown as sent.
import { formatDate, formatDateTime } from "../../format";
import type { DateColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function DateCell({ column, value, ctx }: CellProps<DateColumn>) {
  if (isEmpty(value)) return null;
  if (typeof value !== "string") return <>{String(value)}</>;
  const text =
    column.format === "datetime" ? formatDateTime(value, ctx.locale, ctx.timezone) : formatDate(value, ctx.locale);
  return (
    <time dateTime={value} className="tabular-nums">
      {text}
    </time>
  );
}

// `money` entry: integer minor-unit amount formatted in the panel language and ISO 4217 currency.
import { formatMoney } from "../../format";
import type { MoneyEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function MoneyEntryView({ entry, value, ctx }: EntryProps<MoneyEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  if (typeof value !== "number") return <span className="tabular-nums">{String(value)}</span>;
  return (
    <span className="tabular-nums">{formatMoney(value, entry.currency, ctx.locale, entry.decimals ?? 0)}</span>
  );
}

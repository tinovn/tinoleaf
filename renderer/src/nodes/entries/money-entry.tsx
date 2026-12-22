// `money` entry: integer minor-unit amount formatted in the panel language and ISO 4217 currency.
import { formatMoney } from "../../format";
import { formatMoneyWords } from "../../i18n/vi-money-words";
import type { MoneyEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function MoneyEntryView({ entry, value, ctx }: EntryProps<MoneyEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  if (typeof value !== "number") return <span className="tabular-nums">{String(value)}</span>;
  const decimals = entry.decimals ?? 0;
  const formatted = formatMoney(value, entry.currency, ctx.locale, decimals);
  const words = entry.in_words ? formatMoneyWords(value, entry.currency, ctx.locale, decimals) : "";
  if (!words) return <span className="tabular-nums">{formatted}</span>;
  return (
    <span className="inline-flex flex-col gap-0.5">
      <span className="tabular-nums">{formatted}</span>
      <span className="text-xs text-ink-3">{words}</span>
    </span>
  );
}

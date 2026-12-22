// `money` column: an integer in the smallest unit (http-contract.md §1), shown in the panel language: VND 390000 →
// 390.000 đ, USD 1999 with decimals 2 → $19.99. A value that is not a number is shown as sent.
import { formatMoney } from "../../format";
import { formatMoneyWords } from "../../i18n/vi-money-words";
import type { MoneyColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function MoneyCell({ column, value, ctx }: CellProps<MoneyColumn>) {
  if (isEmpty(value)) return null;
  if (typeof value !== "number") return <>{String(value)}</>;
  const decimals = column.decimals ?? 0;
  const formatted = formatMoney(value, column.currency, ctx.locale, decimals);
  const words = column.in_words ? formatMoneyWords(value, column.currency, ctx.locale, decimals) : "";
  if (!words) return <>{formatted}</>;
  if (ctx.density === "compact") return <span title={words}>{formatted}</span>;
  return (
    <span className="inline-flex min-w-0 max-w-full flex-col items-end gap-0.5">
      <span>{formatted}</span>
      <span className="max-w-full truncate text-[11.5px] leading-tight font-normal text-ink-3" title={words}>
        {words}
      </span>
    </span>
  );
}

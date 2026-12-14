// `money` column: an integer in the smallest unit (http-contract.md §1), shown in the panel language: VND 390000 →
// 390.000 đ, USD 1999 with decimals 2 → $19.99. A value that is not a number is shown as sent.
import { formatMoney } from "../../format";
import type { MoneyColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function MoneyCell({ column, value, ctx }: CellProps<MoneyColumn>) {
  if (isEmpty(value)) return null;
  if (typeof value !== "number") return <>{String(value)}</>;
  return <>{formatMoney(value, column.currency, ctx.locale, column.decimals ?? 0)}</>;
}

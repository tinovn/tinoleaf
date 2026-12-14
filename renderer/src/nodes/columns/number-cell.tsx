// `number` column: the value in the panel language (1.204 in vi, 1,204 in en), with the unit after a non-breaking
// space (32 cái). A value that is not a number is shown as sent.
import { formatNumber } from "../../format";
import type { NumberColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function NumberCell({ column, value, ctx }: CellProps<NumberColumn>) {
  if (isEmpty(value)) return null;
  if (typeof value !== "number") return <>{String(value)}</>;
  const number = formatNumber(value, ctx.locale, column.decimals);
  const text = column.suffix ? `${number}\u00a0${column.suffix}` : number;
  return <>{text}</>;
}

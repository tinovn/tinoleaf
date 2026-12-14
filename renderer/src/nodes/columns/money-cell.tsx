// `money` column cell. Placeholder that shows the raw value; the real cell and its tests come next.
import type { MoneyColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function MoneyCell({ value }: CellProps<MoneyColumn>) {
  return isEmpty(value) ? null : <>{String(value)}</>;
}

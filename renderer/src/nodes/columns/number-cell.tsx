// `number` column cell. Placeholder that shows the raw value; the real cell and its tests come next.
import type { NumberColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function NumberCell({ value }: CellProps<NumberColumn>) {
  return isEmpty(value) ? null : <>{String(value)}</>;
}

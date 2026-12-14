// `date` column cell. Placeholder that shows the raw value; the real cell and its tests come next.
import type { DateColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function DateCell({ value }: CellProps<DateColumn>) {
  return isEmpty(value) ? null : <>{String(value)}</>;
}

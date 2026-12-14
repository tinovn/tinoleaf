// `toggle` column cell. Placeholder that shows the raw value; the real cell and its tests come next.
import type { ToggleColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function ToggleCell({ value }: CellProps<ToggleColumn>) {
  return isEmpty(value) ? null : <>{String(value)}</>;
}

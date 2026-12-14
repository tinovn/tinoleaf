// `badge` column cell. Placeholder that shows the raw value; the real cell and its tests come next.
import type { BadgeColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function BadgeCell({ value }: CellProps<BadgeColumn>) {
  return isEmpty(value) ? null : <>{String(value)}</>;
}

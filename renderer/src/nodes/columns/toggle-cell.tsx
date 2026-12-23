// `toggle` column: a disabled Switch that only shows the value (rows that may be edited draw InlineToggle).
// The accessible name says the column and Có/Không, so the state is not told by position alone.
import { Switch } from "../../tino-ui";
import type { Scalar, ToggleColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

const noop = () => {};

/** The stored value as a switch: on is true, 1, "true" or "1". */
export const isOn = (value: Scalar | undefined): boolean =>
  value === true || value === 1 || value === "true" || value === "1";

export function ToggleCell({ column, value, ctx }: CellProps<ToggleColumn>) {
  if (isEmpty(value)) return null;
  const checked = isOn(value);
  const state = checked ? ctx.text.valueYes : ctx.text.valueNo;
  return <Switch checked={checked} onChange={noop} disabled label={`${column.label}: ${state}`} className="align-middle" />;
}

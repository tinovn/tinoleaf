// `toggle` column: a disabled Switch that only shows the value (rows are not edited from the list). On is true, 1,
// "true" or "1". The accessible name says the column and Có/Không, so the state is not told by position alone.
import { Switch } from "../../tino-ui";
import type { ToggleColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

const noop = () => {};

export function ToggleCell({ column, value, ctx }: CellProps<ToggleColumn>) {
  if (isEmpty(value)) return null;
  const checked = value === true || value === 1 || value === "true" || value === "1";
  const state = checked ? ctx.text.valueYes : ctx.text.valueNo;
  return <Switch checked={checked} onChange={noop} disabled label={`${column.label}: ${state}`} />;
}

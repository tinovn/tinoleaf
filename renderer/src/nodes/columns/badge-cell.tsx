// `badge` column: the label of the matching option in a StatusBadge toned by the option colour. The label is always
// shown, so status is never told by colour alone; a value with no option is shown as sent in a grey badge.
import { StatusBadge, type Tone } from "../../tino-ui";
import type { BadgeColumn, Color } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

const TONE: Record<Color, Tone> = { success: "ok", warning: "warn", danger: "bad", info: "info", neutral: "off" };

export function BadgeCell({ column, value }: CellProps<BadgeColumn>) {
  if (isEmpty(value)) return null;
  const text = String(value);
  const option = column.options.find((o) => o.value === text);
  // `plain`: the label alone, for kinds and groups that are no status.
  if (column.plain) return <span className="max-md:line-clamp-3 max-md:whitespace-normal">{option?.label ?? text}</span>;
  if (!option) return <StatusBadge tone="off">{text}</StatusBadge>;
  return <StatusBadge tone={TONE[option.color]}>{option.label}</StatusBadge>;
}

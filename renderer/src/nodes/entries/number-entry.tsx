// `number` entry: locale-formatted number with tabular digits and optional unit suffix.
import { formatNumber } from "../../format";
import type { NumberEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function NumberEntryView({ entry, value, ctx }: EntryProps<NumberEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  if (typeof value !== "number") return <span className="tabular-nums">{String(value)}</span>;
  const formatted = formatNumber(value, ctx.locale, entry.decimals);
  const text = entry.suffix ? `${formatted}\u00a0${entry.suffix}` : formatted;
  return <span className="tabular-nums">{text}</span>;
}

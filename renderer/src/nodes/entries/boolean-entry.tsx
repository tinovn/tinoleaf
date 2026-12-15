// `boolean` entry: read-only StatusBadge with explicit true/false text (defaulting to panel Có/Không or Yes/No).
import { StatusBadge } from "../../tino-ui";
import type { BooleanEntry } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export function BooleanEntryView({ entry, value, ctx }: EntryProps<BooleanEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  const truthy = value === true || value === 1 || value === "true" || value === "1";
  const label = truthy ? (entry.true_label ?? ctx.text.valueYes) : (entry.false_label ?? ctx.text.valueNo);
  return <StatusBadge tone={truthy ? "ok" : "off"}>{label}</StatusBadge>;
}

// `badge` entry: maps a raw value to a semantic StatusBadge with explicit text (never color alone).
import { StatusBadge, type Tone } from "../../tino-ui";
import type { BadgeEntry, Color } from "../../schema";
import { EmptyValue, isEmpty, type EntryProps } from "./entry-props";

export const TONE: Record<Color, Tone> = { success: "ok", warning: "warn", danger: "bad", info: "info", neutral: "off" };

export function BadgeEntryView({ entry, value }: EntryProps<BadgeEntry>) {
  if (isEmpty(value)) return <EmptyValue />;
  const text = String(value);
  const option = entry.options.find((o) => o.value === text);
  if (entry.plain) return <>{option?.label ?? text}</>;
  if (!option) return <StatusBadge tone="off">{text}</StatusBadge>;
  return <StatusBadge tone={TONE[option.color]}>{option.label}</StatusBadge>;
}

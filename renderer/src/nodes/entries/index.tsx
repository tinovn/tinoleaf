// Registry of read-only infolist entry nodes (6 types of schema v1.2). Unknown entry types from a newer server
// degrade to UnsupportedNode while the rest of the view page renders normally.
import { isKnownEntry, type Entry, type Scalar, type UnknownNode } from "../../schema";
import { UnsupportedNode } from "../unsupported-node";
import { BadgeEntryView } from "./badge-entry";
import { BooleanEntryView } from "./boolean-entry";
import { DateEntryView } from "./date-entry";
import type { EntryContext } from "./entry-props";
import { MoneyEntryView } from "./money-entry";
import { NumberEntryView } from "./number-entry";
import { TextEntryView } from "./text-entry";

export type { EntryContext } from "./entry-props";
export { BadgeEntryView, BooleanEntryView, DateEntryView, MoneyEntryView, NumberEntryView, TextEntryView };

export interface EntryNodeProps {
  entry: Entry | UnknownNode;
  value: Scalar | undefined;
  ctx: EntryContext;
}

export function EntryNode({ entry, value, ctx }: EntryNodeProps) {
  if (!isKnownEntry(entry)) return <UnsupportedNode type={String(entry.type)} where="entry" />;
  switch (entry.type) {
    case "text":
      return <TextEntryView entry={entry} value={value} ctx={ctx} />;
    case "number":
      return <NumberEntryView entry={entry} value={value} ctx={ctx} />;
    case "money":
      return <MoneyEntryView entry={entry} value={value} ctx={ctx} />;
    case "badge":
      return <BadgeEntryView entry={entry} value={value} ctx={ctx} />;
    case "boolean":
      return <BooleanEntryView entry={entry} value={value} ctx={ctx} />;
    case "date":
      return <DateEntryView entry={entry} value={value} ctx={ctx} />;
  }
}

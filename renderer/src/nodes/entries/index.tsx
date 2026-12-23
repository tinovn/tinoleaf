// Registry of read-only infolist entry nodes (8 types of schema v1.7, `app` of 1.21). Unknown entry types from a newer server
// degrade to UnsupportedNode while the rest of the view page renders normally.
import { isKnownEntry, type Entry, type Scalar, type UnknownNode } from "../../schema";
import { AppBlock } from "../../pages/custom/app-block";
import { UnsupportedNode } from "../unsupported-node";
import { BadgeEntryView } from "./badge-entry";
import { BooleanEntryView } from "./boolean-entry";
import { DateEntryView } from "./date-entry";
import type { EntryContext, EntryValue } from "./entry-props";
import { ImageEntryView } from "./image-entry";
import { JsonEntryView } from "./json-entry";
import { MoneyEntryView } from "./money-entry";
import { NumberEntryView } from "./number-entry";
import { TextEntryView } from "./text-entry";

export type { EntryContext, EntryValue } from "./entry-props";
export {
  BadgeEntryView,
  BooleanEntryView,
  DateEntryView,
  ImageEntryView,
  JsonEntryView,
  MoneyEntryView,
  NumberEntryView,
  TextEntryView,
};

export interface EntryNodeProps {
  entry: Entry | UnknownNode;
  value: EntryValue | undefined;
  ctx: EntryContext;
}

const asScalar = (value: EntryValue | undefined): Scalar | undefined =>
  Array.isArray(value) ? undefined : (value as Scalar | undefined);

export function EntryNode({ entry, value, ctx }: EntryNodeProps) {
  if (!isKnownEntry(entry)) return <UnsupportedNode type={String(entry.type)} where="entry" />;
  switch (entry.type) {
    case "text":
      return <TextEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "number":
      return <NumberEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "money":
      return <MoneyEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "badge":
      return <BadgeEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "boolean":
      return <BooleanEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "date":
      return <DateEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "image":
      return <ImageEntryView entry={entry} value={value} ctx={ctx} />;
    case "json":
      return <JsonEntryView entry={entry} value={asScalar(value)} ctx={ctx} />;
    case "app":
      if (!ctx.page) return <UnsupportedNode type={entry.component} where="app component" />;
      return (
        <AppBlock
          // The quick-view drawer steps through records: each one gets its own instance.
          key={ctx.recordKey}
          component={entry.component}
          props={ctx.appProps?.[entry.name] ?? {}}
          page={ctx.page}
        />
      );
  }
}

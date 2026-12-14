// Dashboard widget by type. Temporary: every widget shows as unsupported until stats and table land (P4 agy).
import type { UnknownNode, Widget } from "../../schema";
import { UnsupportedNode } from "../unsupported-node";
import type { WidgetContext } from "./widget-props";

export function WidgetNode({ widget }: { widget: Widget | UnknownNode; ctx: WidgetContext }) {
  return <UnsupportedNode type={String(widget.type)} where="widget" />;
}

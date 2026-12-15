// Dashboard widget by type. A type this renderer does not know (sent by a newer server) is a grey box and loads
// nothing (http-contract.md §1).
import { isKnownWidget, type UnknownNode, type Widget } from "../../schema";
import { UnsupportedNode } from "../unsupported-node";
import { ChartWidget } from "./chart-widget";
import { StatsWidget } from "./stats-widget";
import { TableWidget } from "./table-widget";
import type { WidgetContext } from "./widget-props";

export function WidgetNode({ widget, ctx }: { widget: Widget | UnknownNode; ctx: WidgetContext }) {
  if (!isKnownWidget(widget)) return <UnsupportedNode type={String(widget.type)} where="widget" />;
  switch (widget.type) {
    case "stats":
      return <StatsWidget widget={widget} ctx={ctx} />;
    case "table":
      return <TableWidget widget={widget} ctx={ctx} />;
    case "chart":
      return <ChartWidget widget={widget} ctx={ctx} />;
  }
}

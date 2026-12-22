// Dashboard widget by type. A type this renderer does not know (sent by a newer server) is a grey box and loads
// nothing (http-contract.md §1). ChartWidget and tino-ui chart primitives load on demand via `chartWidgetLoader`.
import { createLazyLoader } from "../../lazy/chunk-loader";
import { LazySection } from "../../lazy/lazy-boundary";
import { isKnownWidget, type UnknownNode, type Widget } from "../../schema";
import { Card, Skeleton } from "../../tino-ui";
import { UnsupportedNode } from "../unsupported-node";
import { StatsWidget } from "./stats-widget";
import { TableWidget } from "./table-widget";
import type { WidgetContext } from "./widget-props";

export const chartWidgetLoader = createLazyLoader(() => import("./chart-widget"));

function ChartChunkSkeleton({ title, subtitle, hero }: { title: string; subtitle?: string; hero: boolean }) {
  return (
    <Card title={title} sub={subtitle} className="h-full flex-1 [&>div]:flex [&>div]:flex-col">
      {hero ? (
        <div aria-busy="true">
          <Skeleton className="h-8 w-44 max-w-full" />
          <Skeleton className="mt-4 h-[104px] w-full rounded-tile" />
        </div>
      ) : (
        <div aria-busy="true">
          <Skeleton className="h-[180px] w-full rounded-tile" />
          <div className="mt-2.5 flex justify-between gap-2">
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
      )}
    </Card>
  );
}

export function WidgetNode({ widget, ctx }: { widget: Widget | UnknownNode; ctx: WidgetContext }) {
  if (!isKnownWidget(widget)) return <UnsupportedNode type={String(widget.type)} where="widget" />;
  switch (widget.type) {
    case "stats":
      return <StatsWidget widget={widget} ctx={ctx} />;
    case "table":
      return <TableWidget widget={widget} ctx={ctx} />;
    case "chart":
      return (
        <LazySection
          loader={chartWidgetLoader}
          fallback={
            <ChartChunkSkeleton
              title={widget.title}
              subtitle={widget.subtitle}
              hero={widget.variant === "area_hero"}
            />
          }
          renderError={(banner) => (
            <Card title={widget.title} sub={widget.subtitle} className="h-full flex-1 [&>div]:flex [&>div]:flex-col">
              <div className="flex h-full min-h-0 flex-1 flex-col justify-center">{banner}</div>
            </Card>
          )}
          render={({ ChartWidget }) => <ChartWidget widget={widget} ctx={ctx} />}
        />
      );
  }
}

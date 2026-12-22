// Renders collapsed detail ChartWidgets via WidgetNode (which loads chart-widget on demand through
// `chartWidgetLoader` and `LazySection` with retry, 404 fallback, and zero duplicate chart chunk code).
import { cx } from "../../tino-ui";
import { WidgetNode } from "../../nodes/widgets";
import type { WidgetContext } from "../../nodes/widgets/widget-props";
import type { ChartWidget as ChartWidgetNode } from "../../schema";

export interface ListKpiHeaderChartsProps {
  charts: readonly ChartWidgetNode[];
  ctx: WidgetContext;
}

export function ListKpiHeaderCharts({ charts, ctx }: ListKpiHeaderChartsProps) {
  return (
    <div className={cx("grid gap-3", charts.length === 1 ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2")}>
      {charts.map((chart) => (
        <WidgetNode key={chart.id} widget={chart} ctx={ctx} />
      ))}
    </div>
  );
}

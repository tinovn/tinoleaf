// Lazy-loaded detail charts mounted only after the user expands the Collapsible below KpiStrip.
import { cx } from "../../tino-ui";
import { ChartWidget } from "../../nodes/widgets/chart-widget";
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
        <ChartWidget key={chart.id} widget={chart} ctx={ctx} />
      ))}
    </div>
  );
}

export default ListKpiHeaderCharts;

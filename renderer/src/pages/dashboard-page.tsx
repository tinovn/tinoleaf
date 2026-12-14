// Overview page (`page.kind = dashboard`, design: showcase tinoleaf overview without the chart): header, then the
// widgets on a grid by `span` — full rows, and `main` + `side` sharing a row as the split columns (one column at
// ≤ 1100 px). Each widget fetches and fails on its own; the page only lays them out.
import { EmptyState, PageHeader, cx } from "../tino-ui";
import { useLocale, useText } from "../i18n";
import { WidgetNode } from "../nodes/widgets";
import type { WidgetContext } from "../nodes/widgets/widget-props";
import type { Page, UnknownNode, Widget } from "../schema";

function spanOf(widget: Widget | UnknownNode): "full" | "main" | "side" {
  const span = (widget as { span?: unknown }).span;
  return span === "main" || span === "side" ? span : "full";
}

export function DashboardPage({ page }: { page: Page }) {
  const t = useText();
  const widgets: ReadonlyArray<Widget | UnknownNode> = page.widgets ?? [];
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const ctx: WidgetContext = { locale, timezone, text: t, base: path };
  return (
    <>
      <PageHeader title={page.page.title} />
      {widgets.length === 0 ? (
        <div className="rounded-card bg-panel shadow-card">
          <EmptyState icon="grid" title={t.dashboardEmptyTitle} text={t.dashboardEmptyText} />
        </div>
      ) : (
        <div className="grid grid-cols-(--cols-split) items-start gap-6">
          {widgets.map((widget, i) => (
            <section
              key={`${String(widget.id)}:${i}`}
              aria-label={(widget as { title?: string }).title}
              className={cx("min-w-0", spanOf(widget) === "full" && "col-span-full")}
            >
              <WidgetNode widget={widget} ctx={ctx} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}

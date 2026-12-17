// Overview page (`page.kind = dashboard`, design: showcase tinoleaf overview without the chart): header, then the
// widgets on a grid by `span` — full rows, and a `main` next to a `side` sharing a row as the split columns (one
// column at ≤ 1100 px). A `main` or `side` with no partner next to it takes the whole row: no empty column beside
// it. Each widget fetches and fails on its own; the page only lays them out.
import { EmptyState, PageHeader, cx } from "../tino-ui";
import { useLocale, useText } from "../i18n";
import { WidgetNode } from "../nodes/widgets";
import type { WidgetContext } from "../nodes/widgets/widget-props";
import type { Page, UnknownNode, Widget } from "../schema";

function spanOf(widget: Widget | UnknownNode): "full" | "main" | "side" {
  const span = (widget as { span?: unknown }).span;
  return span === "main" || span === "side" ? span : "full";
}

/** For each widget, whether it takes a whole row: `full`, or a `main`/`side` not paired with its neighbour. */
export function wholeRows(widgets: ReadonlyArray<Widget | UnknownNode>): boolean[] {
  const spans = widgets.map(spanOf);
  const whole = spans.map(() => true);
  for (let i = 0; i + 1 < spans.length; i++) {
    const [a, b] = [spans[i], spans[i + 1]];
    if (a !== "full" && b !== "full" && a !== b) {
      whole[i] = whole[i + 1] = false;
      i++;
    }
  }
  return whole;
}

export function DashboardPage({ page }: { page: Page }) {
  const t = useText();
  const widgets: ReadonlyArray<Widget | UnknownNode> = page.widgets ?? [];
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const ctx: WidgetContext = { locale, timezone, text: t, base: path };
  const whole = wholeRows(widgets);
  return (
    <>
      <PageHeader title={page.page.title} />
      {widgets.length === 0 ? (
        <div className="rounded-card bg-panel shadow-card">
          <EmptyState icon="grid" title={t.dashboardEmptyTitle} text={t.dashboardEmptyText} />
        </div>
      ) : (
        <div className="grid grid-cols-(--cols-split) items-stretch gap-6">
          {widgets.map((widget, i) => (
            <section
              key={`${String(widget.id)}:${i}`}
              aria-label={(widget as { title?: string }).title}
              className={cx("flex h-full min-w-0 flex-col", whole[i] && "col-span-full")}
            >
              <WidgetNode widget={widget} ctx={ctx} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}

// Overview page (`page.kind = dashboard`, design: showcase tinoleaf overview without the chart): header, optional
// page-level period picker (`page.period`, schema v1.14), then the widgets on a grid by `span` — full rows, and
// a `main` next to a `side` sharing a row as the split columns (one column at ≤ 1100 px). A `main` or `side` with
// no partner next to it takes the whole row: no empty column beside it. Each widget fetches and fails on its own;
// the page only lays them out.
import { useMemo, useState } from "react";
import { EmptyState, PageHeader, cx } from "../tino-ui";
import { useLocale, useText } from "../i18n";
import { WidgetNode } from "../nodes/widgets";
import type { WidgetContext } from "../nodes/widgets/widget-props";
import { useLocation, useRouter } from "../router";
import type { Page, UnknownNode, Widget } from "../schema";
import {
  DashboardPeriodPicker,
  buildDashboardPeriodHref,
  isValidIsoDateRange,
  readDashboardPeriodState,
} from "./dashboard-period-picker";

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
  const router = useRouter();
  const location = useLocation(router);
  const widgets: ReadonlyArray<Widget | UnknownNode> = page.widgets ?? [];
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const periodSpec = page.period;

  const urlPeriod = useMemo(
    () => (periodSpec ? readDashboardPeriodState(periodSpec, location.params) : null),
    [periodSpec, location.params],
  );

  // Local draft when the user picks "Tuỳ chọn…" before both `from` and `to` dates are chosen.
  const [customDraft, setCustomDraft] = useState<{ open: boolean; from: string; to: string }>({
    open: false,
    from: "",
    to: "",
  });

  const activeMode =
    urlPeriod?.mode === "custom" ? "custom" : customDraft.open ? "custom" : (urlPeriod?.mode ?? "");
  const activeFrom = urlPeriod?.mode === "custom" ? urlPeriod.from : customDraft.from;
  const activeTo = urlPeriod?.mode === "custom" ? urlPeriod.to : customDraft.to;

  const handleModeChange = (nextMode: string) => {
    if (!periodSpec || !urlPeriod) return;
    if (nextMode === "custom") {
      setCustomDraft({ open: true, from: activeFrom, to: activeTo });
      if (isValidIsoDateRange(activeFrom, activeTo)) {
        const href = buildDashboardPeriodHref(location.pathname, location.params, periodSpec, {
          mode: "custom",
          from: activeFrom,
          to: activeTo,
          compare: urlPeriod.compare,
        });
        router.navigate(href);
      }
      return;
    }
    setCustomDraft({ open: false, from: "", to: "" });
    const href = buildDashboardPeriodHref(location.pathname, location.params, periodSpec, {
      mode: nextMode,
      compare: urlPeriod.compare,
    });
    router.navigate(href);
  };

  const handleRangeChange = (range: { from: string; to: string }) => {
    if (!periodSpec || !urlPeriod) return;
    setCustomDraft({ open: true, from: range.from, to: range.to });
    if (isValidIsoDateRange(range.from, range.to)) {
      const href = buildDashboardPeriodHref(location.pathname, location.params, periodSpec, {
        mode: "custom",
        from: range.from,
        to: range.to,
        compare: urlPeriod.compare,
      });
      router.navigate(href);
    }
  };

  const handleCompareChange = (nextCompare: boolean) => {
    if (!periodSpec || !urlPeriod) return;
    const href = buildDashboardPeriodHref(location.pathname, location.params, periodSpec, {
      mode: urlPeriod.mode,
      from: urlPeriod.from,
      to: urlPeriod.to,
      compare: nextCompare,
    });
    router.navigate(href);
  };

  const ctx: WidgetContext = {
    locale,
    timezone,
    text: t,
    base: path,
    ...(urlPeriod ? { period: urlPeriod.query } : {}),
  };
  const whole = wholeRows(widgets);

  const periodActions =
    periodSpec && urlPeriod ? (
      <DashboardPeriodPicker
        spec={periodSpec}
        mode={activeMode}
        from={activeFrom}
        to={activeTo}
        compare={urlPeriod.compare}
        text={t}
        onModeChange={handleModeChange}
        onRangeChange={handleRangeChange}
        onCompareChange={handleCompareChange}
      />
    ) : undefined;

  return (
    <>
      <PageHeader title={page.page.title} actions={periodActions} />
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

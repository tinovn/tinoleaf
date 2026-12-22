// Stats widget (design: showcase tinoleaf overview, KpiGrid + Kpi): one KPI card per stat of `_widgets/{id}`. It
// loads, fails and empties on its own so the other widgets keep working (http-contract.md §6). `WidgetError` and
// `leavingPage` are shared with the table widget.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Card, cx, EmptyState, ErrorState, Kpi, KpiGrid, Skeleton, Sparkline, type Hue, type Tone } from "../../tino-ui";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { formatMoneyCompact, formatNumber, formatPercent } from "../../format";
import { retryAfterText, type Text } from "../../i18n";
import type { Color, Locale, Stat, StatsData, StatsWidget as StatsNode } from "../../schema";
import type { WidgetContext } from "./widget-props";

/** Cards drawn while loading: the widget schema does not say how many stats will come. */
const LOADING_CARDS = 4;

const HUE: Record<Color, Hue> = { success: "green", warning: "amber", danger: "red", info: "blue", neutral: "slate" };
const TONE: Record<Color, Tone> = { success: "ok", warning: "warn", danger: "bad", info: "info", neutral: "off" };
const SPARKLINE_COLOR: Record<Color, string> = {
  success: "stroke-hue-green",
  info: "stroke-hue-blue",
  warning: "stroke-warn-bar",
  danger: "stroke-bad-dot",
  neutral: "stroke-brand",
};

function statSparkline(stat: Stat) {
  const points = stat.sparkline;
  if (!Array.isArray(points) || points.length < 2) return undefined;
  if (!points.every((v) => typeof v === "number" && Number.isFinite(v))) return undefined;
  return <Sparkline values={points} color={SPARKLINE_COLOR[stat.color ?? "neutral"]} />;
}

/** Signed out or signed in as someone else: the app is leaving the page, so the widget draws nothing. */
export const leavingPage = (error: unknown): boolean =>
  isApiError(error, "unauthenticated") || isApiError(error, "user-changed");

function errorDetail(error: unknown, text: Text): string | undefined {
  if (!isApiError(error)) return undefined;
  switch (error.kind) {
    case "forbidden":
      return text.forbiddenTitle;
    case "not-found":
      return text.notFoundTitle;
    case "throttled":
      return retryAfterText(text, error.retryAfter);
    case "network":
      return text.networkErrorText;
    default:
      return undefined;
  }
}

/** A widget that could not load: renderer words by error kind, never the server's message, and a Retry button. */
export function WidgetError({ error, text, onRetry }: { error: unknown; text: Text; onRetry: () => void }) {
  return <ErrorState title={text.widgetFailed} detail={errorDetail(error, text)} onRetry={onRetry} />;
}

function statValue(stat: Stat, locale: Locale): string {
  switch (stat.format) {
    case "money":
      return formatMoneyCompact(stat.value, stat.currency ?? "VND", locale, stat.decimals ?? 0);
    case "percent":
      return formatPercent(stat.value, locale, stat.decimals);
    default:
      return formatNumber(stat.value, locale, stat.decimals);
  }
}

function Title({ title }: { title: string | undefined }) {
  return title ? <h2 className="mb-3 text-base font-semibold">{title}</h2> : null;
}

function StatsLoading({ title }: { title: string | undefined }) {
  return (
    <div aria-busy="true" className="flex h-full min-h-0 flex-1 flex-col">
      <Title title={title} />
      <KpiGrid className="flex-1">
        {Array.from({ length: LOADING_CARDS }, (_, i) => (
          <div
            key={i}
            className="@container/kpi flex h-full min-w-0 flex-col gap-2.5 rounded-card bg-panel p-5 shadow-card max-sm:p-4"
          >
            <div className="flex min-w-0 flex-col items-start gap-2 @min-[168px]/kpi:flex-row @min-[168px]/kpi:items-center @min-[168px]/kpi:gap-3">
              <Skeleton className="size-9 shrink-0 rounded-tile" />
              <div className="w-full min-w-0 space-y-2 @min-[168px]/kpi:w-auto @min-[168px]/kpi:flex-1">
                <Skeleton className="h-3 w-20 max-w-full" />
                <Skeleton className="h-5 w-24 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-5 w-28 max-w-full" />
          </div>
        ))}
      </KpiGrid>
    </div>
  );
}

function statNote(stat: Stat, text: Text): string | undefined {
  const prev = stat.previous_value ? text.dashboardPeriodPrevious(stat.previous_value) : undefined;
  if (prev && stat.description) return `${prev} · ${stat.description}`;
  return prev ?? stat.description;
}

// Fewer than four stats fill the row on wide screens instead of leaving empty columns; on the two-column narrow
// grid an odd last card takes the whole row.
const WIDE_COLUMNS: Record<number, string> = {
  1: "min-[901px]:grid-cols-1",
  2: "min-[901px]:grid-cols-2",
  3: "min-[901px]:grid-cols-3",
};
const LONE_LAST_CARD = "max-[900px]:[&>*:last-child:nth-child(odd)]:col-span-2";

export function StatsWidget({ widget, ctx }: { widget: StatsNode; ctx: WidgetContext }) {
  const api = useApi();
  const query = useQuery({
    queryKey: queryKeys.widget(widget.id, ctx.period),
    queryFn: () => (ctx.period ? api.widget(widget.id, ctx.period) : api.widget(widget.id)),
    placeholderData: keepPreviousData,
  });
  const stats = (query.data as Partial<StatsData> | null | undefined)?.stats;

  if (query.isPending) return <StatsLoading title={widget.title} />;
  // An answer without a `stats` list is a broken answer: shown as a failed widget.
  if (query.isError || !Array.isArray(stats)) {
    if (leavingPage(query.error)) return null;
    return (
      <Card title={widget.title} className="h-full flex-1 [&>div]:flex [&>div]:flex-col">
        <div className="flex h-full min-h-0 flex-1 flex-col justify-center">
          <WidgetError error={query.error} text={ctx.text} onRetry={() => void query.refetch()} />
        </div>
      </Card>
    );
  }
  if (stats.length === 0) {
    return (
      <Card title={widget.title} className="h-full flex-1 [&>div]:flex [&>div]:flex-col">
        <div className="flex h-full min-h-0 flex-1 flex-col justify-center">
          <EmptyState title={ctx.text.widgetEmpty} />
        </div>
      </Card>
    );
  }
  return (
    <div
      aria-busy={query.isFetching || undefined}
      className={cx(
        "flex h-full min-h-0 flex-1 flex-col transition-opacity duration-150",
        query.isPlaceholderData && "opacity-60",
      )}
    >
      <Title title={widget.title} />
      <KpiGrid className={cx("flex-1", WIDE_COLUMNS[stats.length], LONE_LAST_CARD)}>
        {stats.map((stat, i) => (
          <Kpi
            key={i}
            label={stat.label}
            value={statValue(stat, ctx.locale)}
            icon={stat.icon ?? "activity"}
            hue={HUE[stat.color ?? "neutral"]}
            chip={stat.badge?.label}
            tone={stat.badge ? TONE[stat.badge.color] : undefined}
            note={statNote(stat, ctx.text)}
            sparkline={statSparkline(stat)}
            className="h-full justify-start! max-sm:[&>p]:flex-col max-sm:[&>p]:gap-1.5 max-sm:[&>p>span]:mt-0 max-sm:[&>p>span]:max-w-full max-sm:[&>p>span]:flex-none max-sm:[&>p>span]:line-clamp-none"
          />
        ))}
      </KpiGrid>
    </div>
  );
}

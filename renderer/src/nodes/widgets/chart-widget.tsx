// Chart widget (design: showcase tong-quan + screens-shop.js): renders bar, grouped_bar, line, area_hero, or
// donut directly on tino-ui's BarChart, LineChart, AreaChart, and DonutChart (zero external chart libraries, zero
// hex colors, zero inline styles). Supports opt-in "Biểu đồ | Bảng số" toggle (`table_view`) and client-side CSV
// export (`csv_download`) on already-loaded data without extra network requests.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AreaChart,
  BarChart,
  Button,
  Card,
  cx,
  DataTable,
  DonutChart,
  DuoIcon,
  EmptyState,
  LineChart,
  Segmented,
  Skeleton,
  StatusBadge,
  type BarSeries,
  type Column as TableColumn,
  type DonutSlice,
  type LineSeries,
  type Tone,
} from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "../../format";
import type { ChartWidget as ChartNode, ChartWidgetData, Color, Locale } from "../../schema";
import { allocateShareTenths, buildChartCsv, downloadChartCsv, formatShareTenths } from "./chart-csv";
import { leavingPage, WidgetError } from "./stats-widget";
import type { WidgetContext } from "./widget-props";

const DEFAULT_SERIES_COLORS: readonly Color[] = ["success", "info", "warning", "danger", "neutral"];

// AreaChart default plot height (104 px) and its axis label row (mt-2 = 8 px, h-4 = 16 px; total 128 px).
const HERO_MIN_HEIGHT = 104;
const HERO_AXIS_HEIGHT = 24;
// BarChart / LineChart default plot height (180 px), x-axis label row (mt-2 + 11.5 px line ≈ 26 px),
// and legend row (mt-3 + 12.5 px line ≈ 30 px; total 56 px when a legend is shown).
const CHART_MIN_HEIGHT = 180;
const CHART_AXIS_HEIGHT = 26;
const CHART_LEGEND_CHROME_HEIGHT = 56;
const MAX_DONUT_SLICES = 6;

const BAR_COLOR: Record<Color, string> = {
  success: "bg-brand",
  info: "bg-hue-blue",
  warning: "bg-warn-bar",
  danger: "bg-bad-dot",
  neutral: "bg-ink-3",
};

const LINE_STYLE: Record<Color, { color: string; dot: string }> = {
  success: { color: "stroke-brand", dot: "bg-brand" },
  info: { color: "stroke-hue-blue", dot: "bg-hue-blue" },
  warning: { color: "stroke-warn-bar", dot: "bg-warn-bar" },
  danger: { color: "stroke-bad-dot", dot: "bg-bad-dot" },
  neutral: { color: "stroke-ink-3", dot: "bg-ink-3" },
};

// Palette-independent categorical hues (never `--color-brand`) ordered for luminance & color-blind contrast
// across all 8 appearance palettes in light and dark themes.
export const DONUT_PALETTE = [
  { strokeClass: "stroke-hue-blue", swatchClass: "bg-hue-blue" },
  { strokeClass: "stroke-warn-bar", swatchClass: "bg-warn-bar" },
  { strokeClass: "stroke-hue-teal", swatchClass: "bg-hue-teal" },
  { strokeClass: "stroke-hue-violet", swatchClass: "bg-hue-violet" },
  { strokeClass: "stroke-hue-green", swatchClass: "bg-hue-green" },
  { strokeClass: "stroke-hue-red", swatchClass: "bg-hue-red" },
] as const;

export const DONUT_OTHER_COLOR = {
  strokeClass: "stroke-ink-3",
  swatchClass: "bg-ink-3",
} as const;

const TONE: Record<Color, Tone> = {
  success: "ok",
  warning: "warn",
  danger: "bad",
  info: "info",
  neutral: "off",
};

const seriesColor = (color: Color | undefined, index: number): Color =>
  color ?? DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!;

function isValidChartData(value: unknown): value is ChartWidgetData {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<ChartWidgetData>;
  if (!Array.isArray(data.labels) || !Array.isArray(data.series)) return false;
  const len = data.labels.length;
  return (
    data.labels.every((label) => typeof label === "string") &&
    data.series.every(
      (item) =>
        Boolean(item) &&
        typeof item.name === "string" &&
        Array.isArray(item.values) &&
        item.values.length === len &&
        item.values.every((v) => typeof v === "number" && Number.isFinite(v)),
    )
  );
}

function isEmptyChart(data: ChartWidgetData, isDonut = false): boolean {
  if (data.labels.length === 0 || data.series.length === 0) return true;
  if (isDonut) {
    return data.series[0]!.values.every((v) => v <= 0);
  }
  return data.series.every((item) => item.values.every((v) => v === 0));
}

/** Builds up to 6 categorical slices plus an optional aggregated "Khác"/"Other" slice from single-series data. */
export function buildDonutSlices(data: ChartWidgetData, otherLabel: string): DonutSlice[] {
  const values = data.series[0]?.values ?? [];
  const entries = data.labels.map((label, index) => {
    const raw = values[index] ?? 0;
    return {
      label,
      value: Number.isFinite(raw) && raw > 0 ? raw : 0,
      index,
    };
  });

  if (entries.length <= MAX_DONUT_SLICES) {
    return entries.map((entry, idx) => ({
      label: entry.label,
      value: entry.value,
      ...DONUT_PALETTE[idx % DONUT_PALETTE.length]!,
    }));
  }

  const ranked = [...entries].sort((a, b) => (b.value !== a.value ? b.value - a.value : a.index - b.index));
  const top = ranked.slice(0, MAX_DONUT_SLICES);
  const otherValue = ranked.slice(MAX_DONUT_SLICES).reduce((sum, item) => sum + item.value, 0);

  const slices: DonutSlice[] = top.map((entry, idx) => ({
    label: entry.label,
    value: entry.value,
    ...DONUT_PALETTE[idx]!,
  }));
  if (otherValue > 0) {
    slices.push({
      label: otherLabel,
      value: otherValue,
      ...DONUT_OTHER_COLOR,
    });
  }
  return slices;
}

function valueFormatter(widget: ChartNode, locale: Locale): (value: number) => string {
  const currency = widget.currency ?? "VND";
  switch (widget.format) {
    case "money":
      return (v) => formatMoney(v, currency, locale, 0);
    case "percent":
      return (v) => formatPercent(v, locale);
    default:
      return (v) => formatNumber(v, locale);
  }
}

function yAxisSetting(widget: ChartNode, locale: Locale): boolean | ((value: number) => string) {
  if (!widget.y_axis) return false;
  const currency = widget.currency ?? "VND";
  switch (widget.format) {
    case "money":
      return (v) => (v === 0 ? "0" : formatMoneyCompact(v, currency, locale, 0));
    case "percent":
      return (v) => formatPercent(v, locale);
    default:
      return true;
  }
}

/** Computes an x-axis tick cadence that prevents adjacent label overlap on narrow viewports or dense ranges. */
function responsiveEvery(requested: number | undefined, count: number, width: number): number {
  const base = requested && requested >= 1 ? requested : 1;
  if (count <= 1 || width <= 0) return base;
  const maxLabels = Math.max(2, Math.floor(width / 64));
  let step = Math.max(base, Math.ceil(count / maxLabels));
  // BarChart always renders the final label (`i === n - 1`); skip steps that also land on `n - 2` when cramped.
  while (step > base && count > 2 && step < count - 1 && (count - 1) % step === 1) {
    step += 1;
  }
  return step;
}

interface ChartTableRow {
  key: string;
  label: string;
  values: number[];
  share: string;
}

function ChartLoading({ hero }: { hero: boolean }) {
  if (hero) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-8 w-44 max-w-full" />
        <Skeleton className="mt-4 h-[104px] w-full rounded-tile" />
      </div>
    );
  }
  return (
    <div aria-busy="true">
      <Skeleton className="h-[180px] w-full rounded-tile" />
      <div className="mt-2.5 flex justify-between gap-2">
        <Skeleton className="h-3 w-10" />
        <Skeleton className="h-3 w-10" />
        <Skeleton className="h-3 w-10" />
        <Skeleton className="h-3 w-10" />
      </div>
    </div>
  );
}

export function ChartWidget({ widget, ctx }: { widget: ChartNode; ctx: WidgetContext }) {
  const api = useApi();
  const isDonut = widget.variant === "donut";
  const ranges = useMemo(() => widget.ranges ?? [], [widget.ranges]);
  const initialRange = useMemo(() => {
    if (ranges.length === 0) return undefined;
    if (widget.default_range && ranges.some((r) => r.key === widget.default_range)) {
      return widget.default_range;
    }
    return ranges[0]!.key;
  }, [ranges, widget.default_range]);

  const [chosenRange, setChosenRange] = useState<string | undefined>(initialRange);
  const [localRangeOverride, setLocalRangeOverride] = useState<string | undefined>(undefined);
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
  const periodSignature = ctx.period
    ? `${ctx.period.period ?? ""}|${ctx.period.from ?? ""}|${ctx.period.to ?? ""}`
    : "";
  const [lastPeriodSignature, setLastPeriodSignature] = useState(periodSignature);
  if (lastPeriodSignature !== periodSignature) {
    setLastPeriodSignature(periodSignature);
    setLocalRangeOverride(undefined);
  }

  const activeRange = chosenRange && ranges.some((r) => r.key === chosenRange) ? chosenRange : initialRange;
  const chartBoxRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const [chartHeight, setChartHeight] = useState(CHART_MIN_HEIGHT);
  const heroBoxRef = useRef<HTMLDivElement>(null);
  const [heroHeight, setHeroHeight] = useState(HERO_MIN_HEIGHT);

  const widgetParams = useMemo(() => {
    if (!ctx.period) return activeRange;
    const validOverride =
      localRangeOverride && ranges.some((r) => r.key === localRangeOverride) ? localRangeOverride : undefined;
    return validOverride ? { ...ctx.period, range: validOverride } : ctx.period;
  }, [ctx.period, activeRange, localRangeOverride, ranges]);

  const query = useQuery({
    queryKey: queryKeys.widget(widget.id, widgetParams),
    queryFn: () => api.widget(widget.id, widgetParams),
    placeholderData: keepPreviousData,
  });

  const rangeOptions = useMemo<Array<[string, string]>>(
    () => ranges.map((option) => [option.key, option.label]),
    [ranges],
  );
  const formatValue = useMemo(() => valueFormatter(widget, ctx.locale), [widget, ctx.locale]);
  const yAxis = useMemo(() => yAxisSetting(widget, ctx.locale), [widget, ctx.locale]);

  const displayedRange = ctx.period
    ? (localRangeOverride ?? (ranges.some((r) => r.key === ctx.period?.period) ? ctx.period.period! : ""))
    : (activeRange ?? "");

  const handleRangeChange = (next: string) => {
    if (ctx.period) {
      setLocalRangeOverride(next);
    } else {
      setChosenRange(next);
    }
  };

  const valid = !query.isPending && !query.isError && isValidChartData(query.data);
  const data = valid ? (query.data as ChartWidgetData) : null;
  const failed = !query.isPending && !valid;
  const empty = data !== null && isEmptyChart(data, isDonut);
  const effectiveView = widget.table_view ? viewMode : "chart";

  const hasCartesianChart =
    effectiveView === "chart" &&
    data !== null &&
    !empty &&
    (widget.variant === "bar" || widget.variant === "grouped_bar" || widget.variant === "line");
  const hasCartesianLegend =
    widget.variant === "line" ||
    ((widget.variant === "bar" || widget.variant === "grouped_bar") && (data?.series.length ?? 0) > 1);
  const chartChromeHeight = hasCartesianLegend ? CHART_LEGEND_CHROME_HEIGHT : CHART_AXIS_HEIGHT;
  const hasAreaHero = effectiveView === "chart" && data !== null && !empty && widget.variant === "area_hero";

  useLayoutEffect(() => {
    if (!hasCartesianChart) {
      return;
    }
    const el = chartBoxRef.current;
    if (!el) {
      return;
    }
    const update = (entries?: ReadonlyArray<ResizeObserverEntry>) => {
      const lastRect = entries?.[entries.length - 1]?.contentRect;
      const boxWidth = Number.isFinite(lastRect?.width) ? lastRect!.width : el.clientWidth;
      setChartWidth((prev) => (prev === boxWidth ? prev : boxWidth));

      const boxHeight = Number.isFinite(lastRect?.height)
        ? lastRect!.height
        : el.clientHeight || el.getBoundingClientRect().height;
      const inner = el.firstElementChild as HTMLElement | null;
      const plot = el.querySelector<HTMLElement>('[role="group"]');
      const measuredChrome =
        inner && plot && plot.offsetHeight > 0 && inner.offsetHeight > plot.offsetHeight
          ? Math.ceil(inner.offsetHeight - plot.offsetHeight)
          : null;
      const chrome = measuredChrome !== null ? Math.max(chartChromeHeight, measuredChrome) : chartChromeHeight;
      const nextHeight = Number.isFinite(boxHeight)
        ? Math.max(CHART_MIN_HEIGHT, Math.floor(boxHeight - chrome))
        : CHART_MIN_HEIGHT;
      setChartHeight((prev) => (prev === nextHeight ? prev : nextHeight));
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver((entries) => update(entries));
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [hasCartesianChart, chartChromeHeight, widget.variant]);

  useLayoutEffect(() => {
    if (!hasAreaHero) {
      return;
    }
    const el = heroBoxRef.current;
    if (!el) {
      return;
    }
    const update = (entries?: ReadonlyArray<ResizeObserverEntry>) => {
      const entryHeight = entries?.[entries.length - 1]?.contentRect?.height;
      const boxHeight = Number.isFinite(entryHeight)
        ? entryHeight!
        : el.clientHeight || el.getBoundingClientRect().height;
      const next = Number.isFinite(boxHeight)
        ? Math.max(HERO_MIN_HEIGHT, Math.floor(boxHeight - HERO_AXIS_HEIGHT))
        : HERO_MIN_HEIGHT;
      setHeroHeight((prev) => (prev === next ? prev : next));
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver((entries) => update(entries));
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [hasAreaHero]);

  const handleDownloadCsv = () => {
    if (!data || empty) return;
    const csv = buildChartCsv({
      data,
      isDonut,
      categoryLabel: ctx.text.chartColCategory,
      shareLabel: ctx.text.chartColShare,
      locale: ctx.locale,
    });
    const suffix = displayedRange || ctx.period?.period || "";
    const filename = `${widget.id}${suffix ? `-${suffix}` : ""}.csv`;
    downloadChartCsv(filename, csv);
  };

  const rangeControl =
    rangeOptions.length > 0 ? (
      <Segmented
        label={ctx.text.chartRangeLabel}
        value={displayedRange}
        options={rangeOptions}
        onChange={handleRangeChange}
      />
    ) : null;

  const viewOptions = useMemo<Array<["chart" | "table", string]>>(
    () => [
      ["chart", ctx.text.chartViewChart],
      ["table", ctx.text.chartViewTable],
    ],
    [ctx.text.chartViewChart, ctx.text.chartViewTable],
  );

  const viewControl = widget.table_view ? (
    <Segmented
      label={ctx.text.chartViewModeLabel}
      value={effectiveView}
      options={viewOptions}
      onChange={setViewMode}
    />
  ) : null;

  const csvControl = widget.csv_download ? (
    <Button
      kind="ghost"
      size="sm"
      disabled={query.isPending || !data || empty}
      icon={<Download className="size-4" strokeWidth={2} aria-hidden="true" />}
      onClick={handleDownloadCsv}
    >
      {ctx.text.chartDownloadCsv}
    </Button>
  ) : null;

  const tableRows = useMemo<ChartTableRow[]>(() => {
    if (!data || empty) return [];
    const shares = isDonut ? allocateShareTenths(data.series[0]?.values ?? []) : [];
    return data.labels.map((label, i) => ({
      key: `${i}-${label}`,
      label,
      values: data.series.map((s) => s.values[i] ?? 0),
      share: isDonut ? formatShareTenths(shares[i] ?? 0, ctx.locale) : "",
    }));
  }, [data, empty, isDonut, ctx.locale]);

  const tableColumns = useMemo<TableColumn<ChartTableRow>[]>(() => {
    if (!data) return [];
    const cols: TableColumn<ChartTableRow>[] = [
      {
        key: "label",
        header: ctx.text.chartColCategory,
        cell: (row) => row.label,
      },
      ...data.series.map(
        (series, si): TableColumn<ChartTableRow> => ({
          key: `series-${si}`,
          header: series.name,
          numeric: true,
          align: "right",
          cell: (row) => formatValue(row.values[si] ?? 0),
        }),
      ),
    ];
    if (isDonut) {
      cols.push({
        key: "share",
        header: ctx.text.chartColShare,
        numeric: true,
        align: "right",
        cell: (row) => row.share,
      });
    }
    return cols;
  }, [data, isDonut, ctx.text.chartColCategory, ctx.text.chartColShare, formatValue]);

  const donutSlices = useMemo(
    () => (isDonut && data && !empty ? buildDonutSlices(data, ctx.text.chartOtherSlice) : []),
    [isDonut, data, empty, ctx.text.chartOtherSlice],
  );

  if (failed && leavingPage(query.error)) return null;

  const tableMobile = isDonut || (data?.series.length ?? 0) > 1 ? "cards" : "table";
  const tableElement =
    data && !empty ? (
      <DataTable
        bare
        embedded
        mobile={tableMobile}
        caption={widget.title}
        rows={tableRows}
        rowKey={(r) => r.key}
        columns={tableColumns}
      />
    ) : null;

  if (widget.variant === "area_hero" && data && !empty) {
    const primary = data.series[0]!;
    const heroDeltaTone = data.delta_tone;
    const hasHeroControls = Boolean(rangeControl || viewControl || csvControl);
    return (
      <section
        aria-label={widget.title}
        aria-busy={query.isFetching || undefined}
        className={cx(
          "flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-card bg-hero px-5 pt-[18px] pb-3.5 text-hero-ink shadow-hero-ring transition-opacity duration-150",
          query.isPlaceholderData && "opacity-60",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[13px] font-medium text-hero-ink-2">
              <DuoIcon name="bars" className="size-[18px] shrink-0 text-hero-accent" />
              <span className="min-w-0">{widget.title}</span>
            </h2>
            {widget.subtitle && <p className="mt-0.5 text-[12.5px] text-hero-ink-2">{widget.subtitle}</p>}
            {(data.summary || data.delta) && (
              <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                {data.summary && (
                  <b className="font-mono text-[32px] leading-[1.05] font-bold tracking-[-0.035em] tabular-nums">
                    {data.summary}
                  </b>
                )}
                {data.delta &&
                  (heroDeltaTone && heroDeltaTone !== "success" ? (
                    <StatusBadge tone={TONE[heroDeltaTone]} dot={false}>
                      {data.delta}
                    </StatusBadge>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-hero-chip px-2.5 py-[3px] text-[12.5px] font-semibold text-hero-accent tabular-nums">
                      {data.delta}
                    </span>
                  ))}
              </p>
            )}
          </div>
          {hasHeroControls && (
            <div data-theme="dark" className="flex max-w-full shrink-0 flex-wrap items-center gap-2">
              {rangeControl}
              {viewControl}
              {csvControl}
            </div>
          )}
        </div>
        {effectiveView === "table" ? (
          <div className="mt-3 rounded-tile bg-panel px-4 py-2 text-ink">{tableElement}</div>
        ) : (
          <div ref={heroBoxRef} className="relative mt-3 min-h-[128px] flex-1">
            <div className="absolute inset-x-0 top-0">
              <AreaChart
                values={primary.values}
                labels={data.labels}
                label={widget.title}
                height={heroHeight}
                tip={(i) => (
                  <>
                    <b>{data.labels[i]}</b>
                    <span>{formatValue(primary.values[i] ?? 0)}</span>
                  </>
                )}
              />
            </div>
          </div>
        )}
      </section>
    );
  }

  const showSummary =
    data !== null &&
    !empty &&
    Boolean(data.delta || (data.summary && (!isDonut || effectiveView === "table")));
  const headerActions =
    showSummary || rangeControl || viewControl || csvControl ? (
      <>
        {showSummary && data ? (
          <div className="flex flex-wrap items-center gap-2">
            {data.summary && (
              <span className="font-mono text-base font-[650] tracking-[-0.02em] text-ink tabular-nums">
                {data.summary}
              </span>
            )}
            {data.delta && (
              <StatusBadge tone={TONE[data.delta_tone ?? "neutral"]} dot={false}>
                {data.delta}
              </StatusBadge>
            )}
          </div>
        ) : null}
        {rangeControl}
        {viewControl}
        {csvControl}
      </>
    ) : undefined;

  let body;
  if (query.isPending) {
    body = <ChartLoading hero={widget.variant === "area_hero"} />;
  } else if (failed || !data) {
    body = (
      <div className="flex h-full min-h-0 flex-1 flex-col justify-center">
        <WidgetError error={query.error} text={ctx.text} onRetry={() => void query.refetch()} />
      </div>
    );
  } else if (empty) {
    body = (
      <div className="flex h-full min-h-0 flex-1 flex-col justify-center">
        <EmptyState icon="bars" title={ctx.text.widgetEmpty} text={ctx.text.chartEmptyText} />
      </div>
    );
  } else if (effectiveView === "table") {
    body = tableElement;
  } else if (isDonut) {
    body = (
      <DonutChart
        slices={donutSlices}
        centerValue={data.summary}
        centerLabel={ctx.text.chartTotalLabel}
        formatValue={formatValue}
        ariaLabel={widget.title}
      />
    );
  } else if (widget.variant === "line") {
    const lineSeries: LineSeries[] = data.series.map((item, idx) => {
      const style = LINE_STYLE[seriesColor(item.color, idx)];
      return {
        name: item.name,
        color: style.color,
        dot: style.dot,
        values: item.values,
      };
    });
    body = (
      <div ref={chartBoxRef} className="relative min-h-[236px] flex-1">
        <div className="absolute inset-x-0 top-0">
          <LineChart
            label={widget.title}
            labels={data.labels}
            series={lineSeries}
            height={chartHeight}
            format={formatValue}
          />
        </div>
      </div>
    );
  } else {
    const barSeries: BarSeries[] = data.series.map((item, idx) => ({
      name: item.name,
      color: BAR_COLOR[seriesColor(item.color, idx)],
      data: item.values,
    }));
    const every = responsiveEvery(widget.every, data.labels.length, chartWidth);
    body = (
      <div
        ref={chartBoxRef}
        className={cx("relative flex-1", hasCartesianLegend ? "min-h-[236px]" : "min-h-[206px]")}
      >
        <div className="absolute inset-x-0 top-0">
          <BarChart
            label={widget.title}
            labels={data.labels}
            series={barSeries}
            mode={widget.variant === "grouped_bar" ? "grouped" : "stacked"}
            yAxis={yAxis}
            formatValue={formatValue}
            highlightLast={widget.highlight_last}
            height={chartHeight}
            every={every}
          />
        </div>
      </div>
    );
  }

  return (
    <Card
      title={widget.title}
      sub={widget.subtitle}
      actions={headerActions}
      className={cx(
        "h-full flex-1 transition-opacity duration-150 [&>div]:flex [&>div]:flex-col",
        query.isPlaceholderData && "opacity-60",
      )}
    >
      {body}
    </Card>
  );
}

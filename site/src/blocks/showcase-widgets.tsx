"use client";
// Interactive preview showcase for `ChartWidget`: switches across all four variants (`bar`, `grouped_bar`, `line`,
// `area_hero`) and time ranges (`7d`, `14d`, `30d`) in both light and dark themes using `tino-ui` charts directly.
import {
  AreaChart,
  BarChart,
  Card,
  DataTable,
  DateRangeInput,
  DonutChart,
  DuoIcon,
  Kpi,
  KpiGrid,
  LineChart,
  Segmented,
  Sparkline,
  StatusBadge,
  Switch,
  type BarSeries,
  type Column as TableColumn,
  type DonutSlice,
  type LineSeries,
} from "@tino/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatMoney, formatMoneyCompact } from "../../../renderer/src/format";
import type { ChartVariant } from "../../../renderer/src/schema";
import revenueFixture from "../../../schema/v1/fixtures/widget-data.chart-revenue.json";
import { useSiteEnv } from "../env";
import { ShowcaseFrame } from "./showcase-frame";

type RangeKey = "7d" | "14d" | "30d";

interface RangeDataset {
  labels: string[];
  online: number[];
  store: number[];
  total: number[];
  delta: string;
}

function buildDataset(range: RangeKey): RangeDataset {
  const baseLabels = revenueFixture.labels;
  const baseTotal = revenueFixture.series[0]!.values;

  let labels: string[];
  let total: number[];
  let delta: string;

  if (range === "7d") {
    labels = baseLabels.slice(-7);
    total = baseTotal.slice(-7);
    delta = "+9,4%";
  } else if (range === "30d") {
    labels = Array.from({ length: 30 }, (_, i) => {
      const day = i + 1;
      return `${String(day).padStart(2, "0")}/11`;
    });
    total = Array.from({ length: 30 }, (_, i) => baseTotal[i % baseTotal.length]!);
    delta = "+18,6%";
  } else {
    labels = baseLabels;
    total = baseTotal;
    delta = revenueFixture.delta;
  }

  const online = total.map((v) => Math.round(v * 0.68));
  const store = total.map((v, i) => v - online[i]!);
  return { labels, online, store, total, delta };
}

export function ChartWidgetShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const [variant, setVariant] = useState<ChartVariant>("bar");
  const [range, setRange] = useState<RangeKey>("14d");
  const [view, setView] = useState<"chart" | "table">("chart");
  const barBoxRef = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState(0);
  const isBar = variant === "bar" || variant === "grouped_bar";

  useEffect(() => {
    if (!isBar) {
      return;
    }
    const el = barBoxRef.current;
    if (!el) {
      return;
    }
    const update = () => {
      setBarWidth(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [isBar]);

  const dataset = useMemo(() => buildDataset(range), [range]);
  const totalSum = useMemo(() => dataset.total.reduce((acc, v) => acc + v, 0), [dataset.total]);
  const summaryText = useMemo(() => formatMoney(totalSum, "VND", lang, 0), [totalSum, lang]);
  const formatVal = useMemo(() => (v: number) => formatMoney(v, "VND", lang, 0), [lang]);
  const formatAxis = useMemo(
    () => (v: number) => (v === 0 ? "0" : formatMoneyCompact(v, "VND", lang, 0)),
    [lang],
  );

  const variantOptions: Array<[ChartVariant, string]> = en
    ? [
        ["bar", "Stacked bar"],
        ["grouped_bar", "Grouped bar"],
        ["line", "Line"],
        ["area_hero", "Hero area"],
        ["donut", "Donut"],
      ]
    : [
        ["bar", "Cột chồng"],
        ["grouped_bar", "Cột nhóm"],
        ["line", "Đường"],
        ["area_hero", "Vùng hero"],
        ["donut", "Biểu đồ tròn"],
      ];

  const rangeOptions: Array<[RangeKey, string]> = en
    ? [
        ["7d", "7 days"],
        ["14d", "14 days"],
        ["30d", "30 days"],
      ]
    : [
        ["7d", "7 ngày"],
        ["14d", "14 ngày"],
        ["30d", "30 ngày"],
      ];

  const title = en ? "Daily revenue" : "Doanh thu theo ngày";
  const subtitle = en ? "Paid orders in store timezone" : "Đơn đã thanh toán theo múi giờ cửa hàng";
  const onlineLabel = en ? "Online" : "Trực tuyến";
  const storeLabel = en ? "In-store" : "Tại cửa hàng";
  const baseEvery = range === "30d" ? 5 : range === "14d" ? 2 : 1;
  const every = useMemo(() => {
    const count = dataset.labels.length;
    if (count <= 1 || barWidth <= 0) return baseEvery;
    const maxLabels = Math.max(2, Math.floor(barWidth / 64));
    let step = Math.max(baseEvery, Math.ceil(count / maxLabels));
    while (step > baseEvery && count > 2 && step < count - 1 && (count - 1) % step === 1) {
      step += 1;
    }
    return step;
  }, [baseEvery, dataset.labels.length, barWidth]);

  const barSeries: BarSeries[] = [
    { name: onlineLabel, color: "bg-brand", data: dataset.online },
    { name: storeLabel, color: "bg-hue-blue", data: dataset.store },
  ];

  const lineSeries: LineSeries[] = [
    { name: onlineLabel, color: "stroke-brand", dot: "bg-brand", values: dataset.online },
    { name: storeLabel, color: "stroke-hue-blue", dot: "bg-hue-blue", values: dataset.store },
  ];

  const donutSlices: DonutSlice[] = en
    ? [
        { label: "Paid", value: 64, strokeClass: "stroke-hue-blue", swatchClass: "bg-hue-blue" },
        { label: "Shipping", value: 18, strokeClass: "stroke-warn-bar", swatchClass: "bg-warn-bar" },
        { label: "Pending", value: 12, strokeClass: "stroke-hue-teal", swatchClass: "bg-hue-teal" },
        { label: "Cancelled", value: 4, strokeClass: "stroke-hue-violet", swatchClass: "bg-hue-violet" },
        { label: "Refunded", value: 2, strokeClass: "stroke-hue-green", swatchClass: "bg-hue-green" },
      ]
    : [
        { label: "Đã thanh toán", value: 64, strokeClass: "stroke-hue-blue", swatchClass: "bg-hue-blue" },
        { label: "Đang giao", value: 18, strokeClass: "stroke-warn-bar", swatchClass: "bg-warn-bar" },
        { label: "Chờ xử lý", value: 12, strokeClass: "stroke-hue-teal", swatchClass: "bg-hue-teal" },
        { label: "Đã huỷ", value: 4, strokeClass: "stroke-hue-violet", swatchClass: "bg-hue-violet" },
        { label: "Hoàn tiền", value: 2, strokeClass: "stroke-hue-green", swatchClass: "bg-hue-green" },
      ];

  const reset = () => {
    setVariant("bar");
    setRange("14d");
    setView("chart");
  };

  const viewOptions: Array<["chart" | "table", string]> = en
    ? [
        ["chart", "Chart"],
        ["table", "Table"],
      ]
    : [
        ["chart", "Biểu đồ"],
        ["table", "Bảng số"],
      ];

  const viewControl = (
    <Segmented
      label={en ? "Chart display mode" : "Chế độ hiển thị biểu đồ"}
      value={view}
      options={viewOptions}
      onChange={setView}
    />
  );

  const rangeControl = (
    <Segmented
      label={en ? "Time range" : "Khoảng thời gian"}
      value={range}
      options={rangeOptions}
      onChange={setRange}
    />
  );

  const tableRows =
    variant === "donut"
      ? donutSlices.map((s, i) => ({
          key: `${i}-${s.label}`,
          label: s.label,
          a: `${s.value}`,
          b: en ? `${s.value}.0%` : `${s.value},0%`,
        }))
      : dataset.labels.map((label, i) => ({
          key: `${i}-${label}`,
          label,
          a: formatVal(dataset.online[i] ?? 0),
          b: formatVal(dataset.store[i] ?? 0),
        }));

  const tableColumns: TableColumn<{ key: string; label: string; a: string; b: string }>[] =
    variant === "donut"
      ? [
          { key: "label", header: en ? "Item" : "Mục", cell: (r) => r.label },
          { key: "a", header: en ? "Orders" : "Số đơn", numeric: true, align: "right", cell: (r) => r.a },
          { key: "b", header: en ? "Share" : "Tỷ trọng", numeric: true, align: "right", cell: (r) => r.b },
        ]
      : [
          { key: "label", header: en ? "Item" : "Mục", cell: (r) => r.label },
          { key: "a", header: onlineLabel, numeric: true, align: "right", cell: (r) => r.a },
          { key: "b", header: storeLabel, numeric: true, align: "right", cell: (r) => r.b },
        ];

  return (
    <ShowcaseFrame
      onReset={reset}
      valuePreview={{ variant, range, points: dataset.labels.length, format: "money", currency: "VND" }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-ink-2">{en ? "Variant" : "Biến thể"}</span>
          <Segmented
            label={en ? "Chart variant" : "Biến thể biểu đồ"}
            value={variant}
            options={variantOptions}
            onChange={setVariant}
          />
        </div>

        {variant === "area_hero" ? (
          <section
            aria-label={title}
            className="flex min-w-0 flex-col justify-between overflow-hidden rounded-card bg-hero px-5 pt-[18px] pb-3.5 text-hero-ink shadow-hero-ring"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0">
                <h3 className="flex items-center gap-2 text-[13px] font-medium text-hero-ink-2">
                  <DuoIcon name="bars" className="size-[18px] shrink-0 text-hero-accent" />
                  <span>{title}</span>
                </h3>
                <p className="mt-0.5 text-[12.5px] text-hero-ink-2">{subtitle}</p>
                <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <b className="font-mono text-[32px] leading-[1.05] font-bold tracking-[-0.035em] tabular-nums">
                    {summaryText}
                  </b>
                  <span className="inline-flex items-center gap-1 rounded-full bg-hero-chip px-2.5 py-[3px] text-[12.5px] font-semibold text-hero-accent tabular-nums">
                    {dataset.delta}
                  </span>
                </p>
              </div>
              <div data-theme="dark" className="flex flex-wrap items-center gap-2 shrink-0">
                {rangeControl}
                {viewControl}
              </div>
            </div>
            {view === "table" ? (
              <div className="mt-3 rounded-tile bg-panel px-4 py-2 text-ink">
                <DataTable bare embedded caption={title} rows={tableRows} rowKey={(r) => r.key} columns={tableColumns} />
              </div>
            ) : (
              <div className="mt-3">
                <AreaChart
                  values={dataset.total}
                  labels={dataset.labels}
                  label={title}
                  tip={(i) => (
                    <>
                      <b>{dataset.labels[i]}</b>
                      <span>{formatVal(dataset.total[i] ?? 0)}</span>
                    </>
                  )}
                />
              </div>
            )}
          </section>
        ) : (
          <Card
            title={variant === "donut" ? (en ? "Orders by status" : "Tỷ trọng đơn theo trạng thái") : title}
            sub={variant === "donut" ? undefined : subtitle}
            actions={
              <>
                {variant !== "donut" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-[650] tracking-[-0.02em] text-ink tabular-nums">
                      {summaryText}
                    </span>
                    <StatusBadge tone="ok" dot={false}>
                      {dataset.delta}
                    </StatusBadge>
                  </div>
                )}
                {variant !== "donut" && rangeControl}
                {viewControl}
              </>
            }
          >
            {view === "table" ? (
              <DataTable bare embedded caption={title} rows={tableRows} rowKey={(r) => r.key} columns={tableColumns} />
            ) : variant === "donut" ? (
              <DonutChart
                slices={donutSlices}
                centerValue="100"
                centerLabel={en ? "Total" : "Tổng cộng"}
                ariaLabel={en ? "Orders by status" : "Tỷ trọng đơn theo trạng thái"}
              />
            ) : variant === "line" ? (
              <LineChart label={title} labels={dataset.labels} series={lineSeries} format={formatVal} />
            ) : (
              <div ref={barBoxRef}>
                <BarChart
                  label={title}
                  labels={dataset.labels}
                  series={barSeries}
                  mode={variant === "grouped_bar" ? "grouped" : "stacked"}
                  yAxis={formatAxis}
                  formatValue={formatVal}
                  highlightLast={variant === "bar"}
                  every={every}
                />
              </div>
            )}
          </Card>
        )}
      </div>
    </ShowcaseFrame>
  );
}

type PeriodKey = "today" | "7d" | "30d" | "quarter" | "custom";

const PERIOD_DEMO: Record<
  PeriodKey,
  {
    revenue: number;
    prevRevenue: number;
    orders: number;
    prevOrders: number;
    avg: number;
    prevAvg: number;
    deltaRev: string;
    deltaOrders: string;
  }
> = {
  today: {
    revenue: 6_450_000,
    prevRevenue: 5_800_000,
    orders: 19,
    prevOrders: 17,
    avg: 339_474,
    prevAvg: 341_176,
    deltaRev: "+11,2%",
    deltaOrders: "+11,8%",
  },
  "7d": {
    revenue: 42_100_000,
    prevRevenue: 37_500_000,
    orders: 124,
    prevOrders: 112,
    avg: 339_516,
    prevAvg: 334_821,
    deltaRev: "+12,3%",
    deltaOrders: "+10,7%",
  },
  "30d": {
    revenue: 128_400_000,
    prevRevenue: 114_540_000,
    orders: 382,
    prevOrders: 352,
    avg: 336_126,
    prevAvg: 325_398,
    deltaRev: "+12,1%",
    deltaOrders: "+8,5%",
  },
  quarter: {
    revenue: 364_200_000,
    prevRevenue: 318_900_000,
    orders: 1_094,
    prevOrders: 980,
    avg: 332_907,
    prevAvg: 325_408,
    deltaRev: "+14,2%",
    deltaOrders: "+11,6%",
  },
  custom: {
    revenue: 68_900_000,
    prevRevenue: 61_200_000,
    orders: 205,
    prevOrders: 186,
    avg: 336_098,
    prevAvg: 329_032,
    deltaRev: "+12,6%",
    deltaOrders: "+10,2%",
  },
};

export function DashboardPeriodShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const compareId = useId();
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [compare, setCompare] = useState(true);
  const [customRange, setCustomRange] = useState({ from: "2026-12-01", to: "2026-12-15" });

  const options: Array<[PeriodKey, string]> = en
    ? [
        ["today", "Today"],
        ["7d", "7 days"],
        ["30d", "30 days"],
        ["quarter", "This quarter"],
        ["custom", "Custom…"],
      ]
    : [
        ["today", "Hôm nay"],
        ["7d", "7 ngày"],
        ["30d", "30 ngày"],
        ["quarter", "Quý này"],
        ["custom", "Tuỳ chọn…"],
      ];

  const metrics = PERIOD_DEMO[period];
  const prevLabel = (v: string) => (en ? `Previous: ${v}` : `Kỳ trước: ${v}`);
  const fmtMoney = (n: number) => formatMoney(n, "VND", lang, 0);
  const fmtCompact = (n: number) => formatMoneyCompact(n, "VND", lang, 0);
  const fmtDelta = (d: string) => (en ? d.replace(",", ".") : d);

  const reset = () => {
    setPeriod("30d");
    setCompare(true);
    setCustomRange({ from: "2026-12-01", to: "2026-12-15" });
  };

  return (
    <ShowcaseFrame
      onReset={reset}
      valuePreview={{
        period,
        ...(period === "custom" ? customRange : {}),
        compare: compare ? 1 : 0,
      }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold tracking-[-0.02em] text-ink">{en ? "Dashboard" : "Tổng quan"}</h3>
          <div className="flex max-w-full flex-wrap items-center gap-2.5">
            <Segmented
              label={en ? "Time period" : "Kỳ thống kê"}
              value={period}
              options={options}
              onChange={setPeriod}
            />
            {period === "custom" && (
              <DateRangeInput variant="filter" from={customRange.from} to={customRange.to} onChange={setCustomRange} />
            )}
            <label
              htmlFor={compareId}
              className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full bg-panel px-3 py-1 text-[13px] font-medium text-ink-2 shadow-ctl ring-1 ring-line-strong"
            >
              <Switch id={compareId} checked={compare} onChange={setCompare} />
              <span className="whitespace-nowrap">{en ? "Compare to previous" : "So với kỳ trước"}</span>
            </label>
          </div>
        </div>
        <KpiGrid minColumnWidth={200}>
          <Kpi
            label={en ? "Revenue" : "Doanh thu"}
            value={fmtCompact(metrics.revenue)}
            icon="coins"
            hue="green"
            chip={compare ? fmtDelta(metrics.deltaRev) : undefined}
            tone={compare ? "ok" : undefined}
            note={compare ? prevLabel(fmtMoney(metrics.prevRevenue)) : undefined}
            sparkline={<Sparkline values={[12, 18, 15, 22, 19, 25, 28]} color="stroke-hue-green" />}
          />
          <Kpi
            label={en ? "Orders" : "Đơn hàng"}
            value={metrics.orders.toLocaleString(en ? "en-US" : "vi-VN")}
            icon="clipboard"
            hue="blue"
            chip={compare ? fmtDelta(metrics.deltaOrders) : undefined}
            tone={compare ? "ok" : undefined}
            note={compare ? prevLabel(metrics.prevOrders.toLocaleString(en ? "en-US" : "vi-VN")) : undefined}
            sparkline={<Sparkline values={[14, 18, 16, 21, 17, 19, 22]} color="stroke-hue-blue" />}
          />
          <Kpi
            label={en ? "Average order value" : "Giá trị đơn trung bình"}
            value={fmtMoney(metrics.avg)}
            icon="card"
            hue="slate"
            note={compare ? prevLabel(fmtMoney(metrics.prevAvg)) : undefined}
          />
        </KpiGrid>
      </div>
    </ShowcaseFrame>
  );
}

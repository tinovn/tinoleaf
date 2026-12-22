import { createRequire } from "node:module";
import { resolve } from "node:path";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { createApiClient } from "../../api/client";
import { ApiError } from "../../api/errors";
import { createSessionGuard } from "../../api/session-guard";
import { en } from "../../i18n/en";
import type { ChartWidget as ChartNode, ChartWidgetData, Page, StatsData, TableWidgetData } from "../../schema";
import { ChartWidget, DONUT_OTHER_COLOR, DONUT_PALETTE, buildDonutSlices } from "./chart-widget";
import { applyAppearance, clearAppearance } from "../../theme/appearance";
import { PALETTES, resolvePaletteColors } from "../../theme/palettes";
import { WidgetNode } from "./index";
import { ctx, fixture, pending, renderWidget, serverAnswer, type WidgetAnswer } from "./test-helpers";

const chartPage = fixture<Page>("page.shop-dashboard-chart");
const barWidget = (chartPage.widgets ?? []).find((w): w is ChartNode => w.type === "chart")!;
const revenueData = fixture<ChartWidgetData>("widget-data.chart-revenue");
const statsData = fixture<StatsData>("stats-data.shop");
const ordersData = fixture<TableWidgetData>("table-widget-data.shop-orders");

const multiSeriesData: ChartWidgetData = {
  labels: ["10/12", "11/12", "12/12", "13/12"],
  series: [
    { name: "Online", color: "success", values: [6_100_000, 7_400_000, 9_800_000, 8_200_000] },
    { name: "Tại cửa hàng", color: "info", values: [2_200_000, 2_600_000, 3_100_000, 3_400_000] },
  ],
  summary: "42.800.000 đ",
  delta: "+11,5%",
  delta_tone: "success",
};

const sevenDayData: ChartWidgetData = {
  labels: revenueData.labels.slice(-7),
  series: [{ ...revenueData.series[0]!, values: revenueData.series[0]!.values.slice(-7) }],
  summary: "75.600.000 đ",
  delta: "+8,4%",
  delta_tone: "success",
};

it("renders the bar variant with summary, delta, y-axis, and keyboard VND tooltip", async () => {
  const { container, widget } = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () =>
    Promise.resolve(revenueData),
  );

  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  expect(screen.getByText("+14,2%")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Doanh thu theo ngày" })).toBeTruthy();
  expect(screen.getByText("Đơn đã thanh toán theo múi giờ cửa hàng")).toBeTruthy();
  expect(widget).toHaveBeenCalledWith("doanh-thu-ngay", "14d");

  // Compact Vietnamese y-axis is rendered when y_axis=true.
  const yAxis = container.querySelector('[data-bar-yaxis="true"]');
  expect(yAxis).toBeTruthy();
  expect(yAxis?.textContent).toContain("tr");

  // Keyboard navigation ArrowRight -> index 0 (02/12: 7.800.000 đ), ArrowRight -> index 1 (03/12: 8.450.000 đ),
  // ArrowLeft -> back to index 0.
  const plot = screen.getByRole("group", { name: "Doanh thu theo ngày" });
  fireEvent.keyDown(plot, { key: "ArrowRight" });
  let status = screen.getByRole("status");
  expect(status.textContent).toContain("02/12");
  expect(status.textContent).toMatch(/7\.800\.000\s*đ/);

  fireEvent.keyDown(plot, { key: "ArrowRight" });
  status = screen.getByRole("status");
  expect(status.textContent).toContain("03/12");
  expect(status.textContent).toMatch(/8\.450\.000\s*đ/);

  fireEvent.keyDown(plot, { key: "ArrowLeft" });
  status = screen.getByRole("status");
  expect(status.textContent).toContain("02/12");
  expect(status.textContent).toMatch(/7\.800\.000\s*đ/);
});

it("renders grouped_bar variant with multi-series legend and semantic color classes", async () => {
  const grouped: ChartNode = {
    type: "chart",
    id: "kenh-ban",
    title: "Doanh thu theo kênh",
    variant: "grouped_bar",
    format: "money",
    currency: "VND",
    y_axis: true,
  };
  const { container, widget } = renderWidget(<ChartWidget widget={grouped} ctx={ctx} />, () =>
    Promise.resolve(multiSeriesData),
  );

  expect(await screen.findByText("42.800.000 đ")).toBeTruthy();
  expect(widget).toHaveBeenCalledWith("kenh-ban", undefined);
  expect(screen.getByText("Online")).toBeTruthy();
  expect(screen.getByText("Tại cửa hàng")).toBeTruthy();
  expect(container.querySelector(".bg-brand")).toBeTruthy();
  expect(container.querySelector(".bg-hue-blue")).toBeTruthy();
});

it("renders line variant with SVG polylines, semantic stroke tokens, and keyboard navigation", async () => {
  const lineWidget: ChartNode = {
    type: "chart",
    id: "ty-le-chuyen-doi",
    title: "Tỷ lệ hoàn tất",
    variant: "line",
    format: "percent",
  };
  const lineData: ChartWidgetData = {
    labels: ["T2", "T3", "T4"],
    series: [
      { name: "Hoàn tất", color: "success", values: [92.5, 94.0, 96.2] },
      { name: "Cảnh báo", color: "warning", values: [4.1, 3.5, 2.0] },
    ],
    summary: "96,2%",
    delta: "+3,7%",
    delta_tone: "success",
  };

  const { container } = renderWidget(<ChartWidget widget={lineWidget} ctx={ctx} />, () => Promise.resolve(lineData));
  expect(await screen.findByText("+3,7%")).toBeTruthy();
  expect(screen.getAllByText("Hoàn tất").length).toBeGreaterThanOrEqual(1);
  expect(container.querySelectorAll("polyline")).toHaveLength(2);
  expect(container.querySelector(".stroke-brand")).toBeTruthy();
  expect(container.querySelector(".stroke-warn-bar")).toBeTruthy();

  const plot = screen.getByRole("group", { name: "Tỷ lệ hoàn tất" });
  expect(screen.getByRole("status").textContent).toContain("96,2%");
  fireEvent.keyDown(plot, { key: "ArrowLeft" });
  expect(screen.getByRole("status").textContent).toContain("94%");
});

it("renders area_hero variant on dark bg-hero surface with AreaChart and English VND formatting", async () => {
  const heroWidget: ChartNode = {
    type: "chart",
    id: "doanh-thu-hero",
    title: "Daily revenue",
    subtitle: "Paid orders",
    variant: "area_hero",
    format: "money",
    currency: "VND",
  };
  const { container } = renderWidget(
    <ChartWidget widget={heroWidget} ctx={{ ...ctx, locale: "en", text: en }} />,
    () => Promise.resolve(revenueData),
  );

  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  expect(container.querySelector(".bg-hero")).toBeTruthy();
  expect(container.querySelector("svg path")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("₫12,100,000");

  const plot = screen.getByRole("group", { name: "Daily revenue" });
  fireEvent.keyDown(plot, { key: "Home" });
  expect(screen.getByRole("status").textContent).toContain("₫7,800,000");
});

it("switches range via Segmented and fetches the exact ?range=7d URL", async () => {
  const user = userEvent.setup();
  const requests: string[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    requests.push(url);
    const body = url.includes("range=7d") ? sevenDayData : revenueData;
    return new Response(JSON.stringify(body), { status: 200 });
  });
  const api = createApiClient({
    base: "/admin",
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: fetchMock,
    cookie: () => "",
  });

  renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, (id, range) => api.widget(id, range));

  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  expect(requests).toEqual(["/admin/_widgets/doanh-thu-ngay?range=14d"]);

  const sevenTab = screen.getByRole("tab", { name: "7 ngày" });
  expect(screen.getByRole("tab", { name: "14 ngày" }).getAttribute("aria-selected")).toBe("true");
  await user.click(sevenTab);

  expect(await screen.findByText("75.600.000 đ")).toBeTruthy();
  expect(sevenTab.getAttribute("aria-selected")).toBe("true");
  expect(requests).toEqual([
    "/admin/_widgets/doanh-thu-ngay?range=14d",
    "/admin/_widgets/doanh-thu-ngay?range=7d",
  ]);
});

it("renders loading skeleton while pending", () => {
  const { container } = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, pending);
  expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Doanh thu theo ngày" })).toBeTruthy();
});

it.each<readonly [string, ChartWidgetData]>([
  ["empty labels", { labels: [], series: [] }],
  [
    "all-zero values",
    { labels: ["14/12", "15/12"], series: [{ name: "Doanh thu", color: "success", values: [0, 0] }] },
  ],
])("renders EmptyState for %s", async (_caseName, payload) => {
  renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () => Promise.resolve(payload));
  expect(await screen.findByText(ctx.text.widgetEmpty)).toBeTruthy();
  expect(screen.getByText(ctx.text.chartEmptyText)).toBeTruthy();
});

it("renders ErrorState without server message and retries on click", async () => {
  const user = userEvent.setup();
  const { widget } = renderWidget(
    <ChartWidget widget={barWidget} ctx={ctx} />,
    serverAnswer(500, { message: "SQLSTATE internal detail" }),
  );

  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
  expect(document.body.textContent).not.toContain("SQLSTATE");

  widget.mockImplementation(() => Promise.resolve(revenueData));
  await user.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  expect(widget).toHaveBeenCalledTimes(2);
});

it("treats malformed chart responses as an error and returns null when unauthenticated", async () => {
  renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () =>
    Promise.resolve({ labels: ["01/12", "02/12"], series: [{ name: "S", values: [1] }] } as unknown as ChartWidgetData),
  );
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();

  const { container } = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () =>
    Promise.reject(new ApiError("unauthenticated", { status: 401 })),
  );
  await waitFor(() => expect(container.firstChild).toBeNull());
});

it("keeps sibling widgets rendered when ChartWidget fails", async () => {
  const answers: Record<string, WidgetAnswer> = {
    "tong-quan": () => Promise.resolve(statsData),
    "doanh-thu-ngay": serverAnswer(500, { message: "boom" }),
    "don-moi-nhat": () => Promise.resolve(ordersData),
  };
  renderWidget(
    <>
      {(chartPage.widgets ?? []).map((w) => (
        <WidgetNode key={w.id} widget={w} ctx={ctx} />
      ))}
    </>,
    (id, range) => answers[id]!(id, range),
  );

  expect(await screen.findByText("1.204")).toBeTruthy();
  expect(await screen.findByText("DH-1042")).toBeTruthy();
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
  expect(screen.getAllByText(ctx.text.widgetFailed)).toHaveLength(1);
});

it("fills card height across states, centers empty/error vertically, and keeps data charts top-aligned", async () => {
  // Loading state stretches the card and keeps skeletons top-aligned.
  const loadingView = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, pending);
  const loadingCard = loadingView.container.querySelector("section");
  expect(loadingCard?.className).toContain("h-full");
  expect(loadingCard?.className).toContain("flex-1");
  expect(loadingView.container.querySelector('[aria-busy="true"]')?.closest(".justify-center")).toBeNull();
  loadingView.unmount();

  // Bar data chart stretches the card without centering the plot.
  const barView = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () => Promise.resolve(revenueData));
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  const barCard = barView.container.querySelector("section");
  expect(barCard?.className).toContain("h-full");
  expect(barCard?.className).toContain("flex-1");
  expect(screen.getByRole("group", { name: "Doanh thu theo ngày" }).closest(".justify-center")).toBeNull();
  barView.unmount();

  // Line data chart stretches the card without centering the plot.
  const lineWidget: ChartNode = {
    type: "chart",
    id: "ty-le-line",
    title: "Tỷ lệ line",
    variant: "line",
    format: "percent",
  };
  const lineView = renderWidget(<ChartWidget widget={lineWidget} ctx={ctx} />, () =>
    Promise.resolve({
      labels: ["T2", "T3"],
      series: [{ name: "Hoàn tất", color: "success", values: [92, 95] }],
    }),
  );
  const linePlot = await screen.findByRole("group", { name: "Tỷ lệ line" });
  expect(lineView.container.querySelector("section")?.className).toContain("h-full");
  expect(linePlot.closest(".justify-center")).toBeNull();
  lineView.unmount();

  // Hero area chart stretches its bg-hero surface and stays top-aligned (no justify-between or justify-center).
  const heroWidget: ChartNode = {
    type: "chart",
    id: "doanh-thu-hero",
    title: "Doanh thu hero",
    variant: "area_hero",
    format: "money",
    currency: "VND",
  };
  const heroView = renderWidget(<ChartWidget widget={heroWidget} ctx={ctx} />, () => Promise.resolve(revenueData));
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  const heroCard = heroView.container.querySelector(".bg-hero");
  expect(heroCard?.className).toContain("h-full");
  expect(heroCard?.className).toContain("flex-1");
  expect(heroCard?.className).not.toContain("justify-between");
  expect(heroCard?.className).not.toContain("justify-center");
  heroView.unmount();

  // Empty state centers vertically inside the stretched card body.
  const emptyView = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () =>
    Promise.resolve({ labels: [], series: [] }),
  );
  const emptyHeading = await screen.findByText(ctx.text.widgetEmpty);
  const emptyCenter = emptyHeading.closest(".justify-center");
  expect(emptyCenter).toBeTruthy();
  expect(emptyCenter?.className).toContain("flex-col");
  expect(emptyCenter?.className).toContain("h-full");
  expect(emptyView.container.querySelector("section")?.className).toContain("h-full");
  emptyView.unmount();

  // Error state centers vertically inside the stretched card body.
  const errorView = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, serverAnswer(500, { message: "err" }));
  const errorTitle = await screen.findByText(ctx.text.widgetFailed);
  const errorCenter = errorTitle.closest(".justify-center");
  expect(errorCenter).toBeTruthy();
  expect(errorCenter?.className).toContain("flex-col");
  expect(errorCenter?.className).toContain("h-full");
  expect(errorView.container.querySelector("section")?.className).toContain("h-full");
});

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

it("resizes area_hero AreaChart height with ResizeObserver, clamps at 104 px, disconnects on unmount, and passes axe", async () => {
  interface ObserverRecord {
    targets: Set<Element>;
    disconnected: boolean;
    notify: (target: Element, height: number) => void;
  }
  const observers: ObserverRecord[] = [];
  class FakeResizeObserver {
    private readonly record: ObserverRecord;
    constructor(cb: ResizeObserverCallback) {
      const targets = new Set<Element>();
      this.record = {
        targets,
        disconnected: false,
        notify: (target: Element, height: number) => {
          if (this.record.disconnected || !targets.has(target)) return;
          cb(
            [
              {
                target,
                contentRect: {
                  x: 0,
                  y: 0,
                  top: 0,
                  left: 0,
                  right: 600,
                  bottom: height,
                  width: 600,
                  height,
                  toJSON: () => ({}),
                },
              } as ResizeObserverEntry,
            ],
            this as unknown as ResizeObserver,
          );
        },
      };
      observers.push(this.record);
    }
    observe(target: Element) {
      this.record.targets.add(target);
    }
    unobserve(target: Element) {
      this.record.targets.delete(target);
    }
    disconnect() {
      this.record.disconnected = true;
      this.record.targets.clear();
    }
  }

  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  try {
    const heroWidget: ChartNode = {
      type: "chart",
      id: "doanh-thu-hero-fill",
      title: "Doanh thu hero",
      subtitle: "Đơn đã thanh toán",
      variant: "area_hero",
      format: "money",
      currency: "VND",
    };
    const view = renderWidget(<ChartWidget widget={heroWidget} ctx={ctx} />, () => Promise.resolve(revenueData));
    expect(await screen.findByText("140.570.000 đ")).toBeTruthy();

    const plot = screen.getByRole("group", { name: "Doanh thu hero" });
    const heroCard = view.container.querySelector(".bg-hero") as HTMLElement;
    const absLayer = plot.parentElement?.parentElement as HTMLElement;
    const heroBox = absLayer.parentElement as HTMLElement;

    expect(heroBox.className).toContain("relative");
    expect(heroBox.className).toContain("mt-3");
    expect(heroBox.className).toContain("min-h-[128px]");
    expect(heroBox.className).toContain("flex-1");
    expect(absLayer.className).toContain("absolute");
    expect(absLayer.className).toContain("inset-x-0");
    expect(absLayer.className).toContain("top-0");

    const heroObserver = observers.find((o) => o.targets.has(heroBox));
    expect(heroObserver).toBeDefined();

    // Unstretched box (exact 104 px plot + 24 px axis row = 128 px) keeps 104 px height.
    act(() => heroObserver!.notify(heroBox, 128));
    expect(plot.style.height).toBe("104px");

    // Stretched box (320 px) grows AreaChart plot to 320 - 24 = 296 px.
    act(() => heroObserver!.notify(heroBox, 320));
    expect(plot.style.height).toBe("296px");

    // Dot, axis ticks, and tooltip stay intact and interactive at the taller height.
    expect(plot.querySelector(".bg-hero-stroke")).toBeTruthy();
    const axisRow = plot.nextElementSibling as HTMLElement | null;
    expect(axisRow?.textContent).toContain("02/12");
    expect(axisRow?.textContent).toContain("15/12");
    expect(screen.getByRole("status").textContent).toContain("15/12");
    fireEvent.keyDown(plot, { key: "Home" });
    expect(screen.getByRole("status").textContent).toContain("02/12");

    // axe WCAG 2.2 AA stays clean on the stretched hero widget.
    const results = await axe.run(heroCard, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);

    // Shrinking the box lowers the chart height accordingly and never drops below 104 px.
    act(() => heroObserver!.notify(heroBox, 220));
    expect(plot.style.height).toBe("196px");
    act(() => heroObserver!.notify(heroBox, 128));
    expect(plot.style.height).toBe("104px");
    act(() => heroObserver!.notify(heroBox, 80));
    expect(plot.style.height).toBe("104px");

    // Unmounting disconnects the ResizeObserver.
    view.unmount();
    expect(heroObserver!.disconnected).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});

const donutData = fixture<ChartWidgetData>("widget-data.chart-donut");

it("renders DonutChart with center total, legend values/percentages, keyboard focus, and passes axe", async () => {
  const donutWidget: ChartNode = {
    type: "chart",
    id: "orders-by-status",
    title: "Tỷ trọng đơn theo trạng thái",
    variant: "donut",
    format: "number",
    table_view: true,
    csv_download: true,
  };
  const { container } = renderWidget(<ChartWidget widget={donutWidget} ctx={ctx} />, () => Promise.resolve(donutData));

  expect(await screen.findByText("Đã thanh toán")).toBeTruthy();
  expect(screen.getByText("64,0%")).toBeTruthy();
  expect(screen.getByText("18,0%")).toBeTruthy();
  expect(container.querySelector('[data-donut-center="true"]')?.textContent).toContain("100");
  expect(container.querySelector('[data-donut-center="true"]')?.textContent).toContain("Tổng cộng");
  expect(container.querySelectorAll("[data-donut-slice]")).toHaveLength(5);

  const ring = screen.getByRole("group", { name: "Tỷ trọng đơn theo trạng thái" });
  fireEvent.keyDown(ring, { key: "ArrowRight" });
  expect(screen.getByRole("status").textContent).toContain("Đã thanh toán");
  expect(screen.getByRole("status").textContent).toContain("64");
  expect(screen.getByRole("status").textContent).toContain("64,0%");

  const results = await axe.run(container, {
    runOnly: { type: "tag", values: WCAG_TAGS },
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
});

it("groups slices beyond 6 into Khác, renders single 100% full circle, and shows EmptyState for zero total", async () => {
  const nineSlices: ChartWidgetData = {
    labels: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
    series: [{ name: "Số lượng", values: [10, 50, 20, 40, 30, 60, 5, 3, 2] }],
  };
  const grouped = buildDonutSlices(nineSlices, ctx.text.chartOtherSlice);
  expect(grouped).toHaveLength(7);
  expect(grouped.map((s) => [s.label, s.value])).toEqual([
    ["F", 60],
    ["B", 50],
    ["D", 40],
    ["E", 30],
    ["C", 20],
    ["A", 10],
    ["Khác", 10],
  ]);
  expect(grouped[6]!.strokeClass).toBe(DONUT_OTHER_COLOR.strokeClass);

  // Single 100% slice renders a closed circle without dividers.
  const singleWidget: ChartNode = {
    type: "chart",
    id: "single-donut",
    title: "Một lát",
    variant: "donut",
    format: "number",
  };
  const singleView = renderWidget(<ChartWidget widget={singleWidget} ctx={ctx} />, () =>
    Promise.resolve({ labels: ["Duy nhất"], series: [{ name: "Số đơn", values: [42] }], summary: "42" }),
  );
  expect(await screen.findByText("Duy nhất")).toBeTruthy();
  expect(singleView.container.querySelector("circle[data-donut-slice='0']")).toBeTruthy();
  expect(singleView.container.querySelectorAll("[data-donut-divider]")).toHaveLength(0);
  singleView.unmount();

  // Zero-total donut shows EmptyState and never produces NaN.
  const emptyView = renderWidget(<ChartWidget widget={singleWidget} ctx={ctx} />, () =>
    Promise.resolve({ labels: ["A", "B"], series: [{ name: "Số đơn", values: [0, 0] }] }),
  );
  expect(await screen.findByText(ctx.text.widgetEmpty)).toBeTruthy();
  expect(emptyView.container.textContent).not.toContain("NaN");
});

it("uses palette-independent tokens (no bg-brand/stroke-brand) with distinct adjacent slices across all 8 palettes", () => {
  expect(DONUT_PALETTE).toHaveLength(6);
  const allTokens = [...DONUT_PALETTE, DONUT_OTHER_COLOR];
  for (const entry of allTokens) {
    expect(entry.strokeClass).not.toContain("brand");
    expect(entry.swatchClass).not.toContain("brand");
  }
  const uniqueStrokes = new Set(allTokens.map((t) => t.strokeClass));
  expect(uniqueStrokes.size).toBe(allTokens.length);
  for (let i = 0; i < allTokens.length; i++) {
    const next = allTokens[(i + 1) % allTokens.length]!;
    expect(allTokens[i]!.strokeClass).not.toBe(next.strokeClass);
  }
  // Applying each of the 8 palettes in light & dark never overrides --color-hue-* tokens.
  const root = document.createElement("div");
  try {
    for (const spec of PALETTES) {
      const colors = resolvePaletteColors(spec.key, { name: "Shop" });
      for (const theme of ["light", "dark"] as const) {
        applyAppearance(
          { palette: spec.key, brandColor: colors.brand, chromeColor: colors.chrome, font: "inter", corners: "round" },
          theme,
          root,
        );
        expect(root.style.getPropertyValue("--color-hue-blue")).toBe("");
        expect(root.style.getPropertyValue("--color-warn-bar")).toBe("");
        expect(root.style.getPropertyValue("--color-hue-teal")).toBe("");
        expect(root.style.getPropertyValue("--color-hue-violet")).toBe("");
        expect(root.style.getPropertyValue("--color-hue-green")).toBe("");
        expect(root.style.getPropertyValue("--color-hue-red")).toBe("");
      }
    }
  } finally {
    clearAppearance(root);
  }
});

it("toggles between Biểu đồ and Bảng số without refetching, omits controls when default off, and downloads CSV", async () => {
  const user = userEvent.setup();

  // Default-off bar chart must render neither the view toggle nor the CSV download button.
  const legacyView = renderWidget(<ChartWidget widget={barWidget} ctx={ctx} />, () => Promise.resolve(revenueData));
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  expect(screen.queryByRole("tablist", { name: ctx.text.chartViewModeLabel })).toBeNull();
  expect(screen.queryByRole("button", { name: ctx.text.chartDownloadCsv })).toBeNull();
  legacyView.unmount();

  // Donut with table_view + csv_download: switches to accessible table with Share column, zero extra API calls.
  const donutWidget: ChartNode = {
    type: "chart",
    id: "orders-by-status",
    title: "Tỷ trọng đơn theo trạng thái",
    variant: "donut",
    format: "number",
    table_view: true,
    csv_download: true,
  };
  const { widget: apiCall, container } = renderWidget(<ChartWidget widget={donutWidget} ctx={ctx} />, () =>
    Promise.resolve(donutData),
  );
  expect(await screen.findByText("Đã thanh toán")).toBeTruthy();
  expect(apiCall).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole("tab", { name: "Bảng số" }));
  const table = screen.getByRole("table", { name: "Tỷ trọng đơn theo trạng thái" });
  expect(table).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Mục" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Số đơn" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Tỷ trọng" })).toBeTruthy();
  expect(table.textContent).toContain("64,0%");
  expect(apiCall).toHaveBeenCalledTimes(1);

  // Switch back to Biểu đồ without refetching.
  await user.click(screen.getByRole("tab", { name: "Biểu đồ" }));
  expect(container.querySelector("[data-donut-center='true']")).toBeTruthy();
  expect(apiCall).toHaveBeenCalledTimes(1);

  // Clicking Tải CSV triggers a Blob download with UTF-8 BOM and matching rows.
  let capturedBlob: Blob | null = null;
  let capturedFilename = "";
  const createUrl = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    capturedBlob = blob as Blob;
    return "blob:donut-csv";
  });
  const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function click() {
    capturedFilename = this.download;
  };
  try {
    await user.click(screen.getByRole("button", { name: "Tải CSV" }));
    expect(capturedFilename).toBe("orders-by-status.csv");
    expect(capturedBlob).not.toBeNull();
    const bytes = new Uint8Array(await capturedBlob!.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text).toContain("Đã thanh toán,64");
  } finally {
    HTMLAnchorElement.prototype.click = origClick;
    createUrl.mockRestore();
    revokeUrl.mockRestore();
  }
});

it("keeps area_hero controls inside data-theme=dark and renders readable bg-panel table when toggled", async () => {
  const user = userEvent.setup();
  const heroWidget: ChartNode = {
    type: "chart",
    id: "doanh-thu-hero-table",
    title: "Doanh thu hero",
    variant: "area_hero",
    format: "money",
    currency: "VND",
    table_view: true,
    csv_download: true,
  };
  const { container } = renderWidget(<ChartWidget widget={heroWidget} ctx={ctx} />, () => Promise.resolve(revenueData));
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();

  const darkWrap = container.querySelector('[data-theme="dark"]');
  expect(darkWrap).toBeTruthy();
  expect(darkWrap?.textContent).toContain("Bảng số");
  expect(darkWrap?.textContent).toContain("Tải CSV");

  await user.click(screen.getByRole("tab", { name: "Bảng số" }));
  const table = screen.getByRole("table", { name: "Doanh thu hero" });
  expect(table.closest(".bg-panel")).toBeTruthy();
  expect(table.closest('[data-theme="dark"]')).toBeNull();
});

it("disables Tải CSV button when loading or empty", async () => {
  const widgetWithCsv: ChartNode = {
    type: "chart",
    id: "csv-disabled-check",
    title: "Kiểm nút CSV",
    variant: "bar",
    csv_download: true,
  };
  const loadingView = renderWidget(<ChartWidget widget={widgetWithCsv} ctx={ctx} />, pending);
  expect((screen.getByRole("button", { name: "Tải CSV" }) as HTMLButtonElement).disabled).toBe(true);
  loadingView.unmount();

  renderWidget(<ChartWidget widget={widgetWithCsv} ctx={ctx} />, () => Promise.resolve({ labels: [], series: [] }));
  expect(await screen.findByText(ctx.text.widgetEmpty)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Tải CSV" }) as HTMLButtonElement).disabled).toBe(true);
});

it("resizes BarChart and LineChart height with ResizeObserver, stays 180px unstretched, and restores after Bảng số toggle", async () => {
  interface ObserverRecord {
    targets: Set<Element>;
    disconnected: boolean;
    notify: (target: Element, width: number, height: number) => void;
  }
  const observers: ObserverRecord[] = [];
  class FakeResizeObserver {
    private readonly record: ObserverRecord;
    constructor(cb: ResizeObserverCallback) {
      const targets = new Set<Element>();
      this.record = {
        targets,
        disconnected: false,
        notify: (target: Element, width: number, height: number) => {
          if (this.record.disconnected || !targets.has(target)) return;
          cb(
            [
              {
                target,
                contentRect: {
                  x: 0,
                  y: 0,
                  top: 0,
                  left: 0,
                  right: width,
                  bottom: height,
                  width,
                  height,
                  toJSON: () => ({}),
                },
              } as ResizeObserverEntry,
            ],
            this as unknown as ResizeObserver,
          );
        },
      };
      observers.push(this.record);
    }
    observe(target: Element) {
      this.record.targets.add(target);
    }
    unobserve(target: Element) {
      this.record.targets.delete(target);
    }
    disconnect() {
      this.record.disconnected = true;
      this.record.targets.clear();
    }
  }

  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  const user = userEvent.setup();
  try {
    // Single-series bar chart with table_view toggle.
    const barWithTable: ChartNode = { ...barWidget, table_view: true };
    const barView = renderWidget(<ChartWidget widget={barWithTable} ctx={ctx} />, () => Promise.resolve(revenueData));
    expect(await screen.findByText("140.570.000 đ")).toBeTruthy();

    let barPlot = screen.getByRole("group", { name: "Doanh thu theo ngày" });
    let barAbsLayer = barPlot.closest("figure")?.parentElement as HTMLElement;
    let barBox = barAbsLayer.parentElement as HTMLElement;

    expect(barBox.className).toContain("relative");
    expect(barBox.className).toContain("flex-1");
    expect(barBox.className).toContain("min-h-[206px]");
    expect(barAbsLayer.className).toContain("absolute");
    expect(barAbsLayer.className).toContain("inset-x-0");
    expect(barAbsLayer.className).toContain("top-0");

    const firstObserver = observers.find((o) => !o.disconnected && o.targets.has(barBox));
    expect(firstObserver).toBeDefined();

    // Unstretched box (206 px = 180 px plot + 26 px x-axis) stays at 180 px.
    act(() => firstObserver!.notify(barBox, 720, 206));
    expect(barPlot.style.height).toBe("180px");

    // Stretched box (380 px) grows BarChart plot to 380 - 26 = 354 px (and y-axis matches).
    act(() => firstObserver!.notify(barBox, 720, 380));
    expect(barPlot.style.height).toBe("354px");
    const yAxis = barView.container.querySelector('[data-bar-yaxis="true"]') as HTMLElement | null;
    expect(yAxis?.style.height).toBe("354px");

    // Toggle to "Bảng số" disconnects observer; toggling back to "Biểu đồ" re-observes and restores height.
    await user.click(screen.getByRole("tab", { name: "Bảng số" }));
    expect(firstObserver!.disconnected).toBe(true);
    expect(screen.getByRole("table", { name: "Doanh thu theo ngày" })).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Biểu đồ" }));
    barPlot = screen.getByRole("group", { name: "Doanh thu theo ngày" });
    barAbsLayer = barPlot.closest("figure")?.parentElement as HTMLElement;
    barBox = barAbsLayer.parentElement as HTMLElement;
    // Before observer notifies (jsdom clientHeight=0), falls back cleanly to 180 px (no stale loop).
    expect(barPlot.style.height).toBe("180px");
    const resumedObserver = observers.find((o) => !o.disconnected && o.targets.has(barBox));
    expect(resumedObserver).toBeDefined();
    act(() => resumedObserver!.notify(barBox, 720, 380));
    expect(barPlot.style.height).toBe("354px");
    // Smaller box never shrinks below 180 px.
    act(() => resumedObserver!.notify(barBox, 720, 150));
    expect(barPlot.style.height).toBe("180px");

    barView.unmount();
    expect(resumedObserver!.disconnected).toBe(true);

    // Line chart (always has legend chrome = 56 px, min-h-[236px]).
    const lineWidget: ChartNode = {
      type: "chart",
      id: "ty-le-line-fill",
      title: "Tỷ lệ theo ngày",
      variant: "line",
      format: "percent",
    };
    const lineView = renderWidget(<ChartWidget widget={lineWidget} ctx={ctx} />, () =>
      Promise.resolve({
        labels: ["T2", "T3", "T4"],
        series: [{ name: "Hoàn tất", color: "success", values: [91, 94, 96] }],
      }),
    );
    const linePlot = await screen.findByRole("group", { name: "Tỷ lệ theo ngày" });
    const lineAbsLayer = linePlot.closest("figure")?.parentElement as HTMLElement;
    const lineBox = lineAbsLayer.parentElement as HTMLElement;

    expect(lineBox.className).toContain("relative");
    expect(lineBox.className).toContain("flex-1");
    expect(lineBox.className).toContain("min-h-[236px]");
    expect(lineAbsLayer.className).toContain("absolute");

    const lineObserver = observers.find((o) => !o.disconnected && o.targets.has(lineBox));
    expect(lineObserver).toBeDefined();

    // Unstretched (236 px) stays 180 px; stretched (400 px) grows to 400 - 56 = 344 px.
    act(() => lineObserver!.notify(lineBox, 640, 236));
    expect(linePlot.style.height).toBe("180px");
    act(() => lineObserver!.notify(lineBox, 640, 400));
    expect(linePlot.style.height).toBe("344px");
    act(() => lineObserver!.notify(lineBox, 640, 180));
    expect(linePlot.style.height).toBe("180px");

    lineView.unmount();
    expect(lineObserver!.disconnected).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("renders mobile card column labels in Bảng số for donut and multi-series charts", async () => {
  const user = userEvent.setup();

  // Donut table (3 columns: Mục, Số đơn, Tỷ trọng) renders mobile card labels inside tbody cells.
  const donutWidget: ChartNode = {
    type: "chart",
    id: "orders-by-status-mobile-labels",
    title: "Tỷ trọng đơn theo trạng thái",
    variant: "donut",
    format: "number",
    table_view: true,
  };
  const donutView = renderWidget(<ChartWidget widget={donutWidget} ctx={ctx} />, () => Promise.resolve(donutData));
  expect(await screen.findByText("Đã thanh toán")).toBeTruthy();
  await user.click(screen.getByRole("tab", { name: "Bảng số" }));

  const donutTable = screen.getByRole("table", { name: "Tỷ trọng đơn theo trạng thái" });
  expect(donutTable.className).toContain("max-md:block");
  const firstDonutRow = donutTable.querySelector("tbody tr") as HTMLElement;
  const donutLabels = Array.from(firstDonutRow.querySelectorAll("td span.max-md\\:block")).map((el) => el.textContent);
  expect(donutLabels).toEqual(["Số đơn", "Tỷ trọng"]);
  donutView.unmount();

  // Multi-series grouped_bar table renders each series header as a mobile card label.
  const groupedWidget: ChartNode = {
    type: "chart",
    id: "kenh-ban-mobile-labels",
    title: "Doanh thu theo kênh",
    variant: "grouped_bar",
    format: "money",
    currency: "VND",
    table_view: true,
  };
  const groupedView = renderWidget(<ChartWidget widget={groupedWidget} ctx={ctx} />, () =>
    Promise.resolve(multiSeriesData),
  );
  expect(await screen.findByText("42.800.000 đ")).toBeTruthy();
  await user.click(screen.getByRole("tab", { name: "Bảng số" }));

  const groupedTable = screen.getByRole("table", { name: "Doanh thu theo kênh" });
  expect(groupedTable.className).toContain("max-md:block");
  const firstGroupedRow = groupedTable.querySelector("tbody tr") as HTMLElement;
  const groupedLabels = Array.from(firstGroupedRow.querySelectorAll("td span.max-md\\:block")).map(
    (el) => el.textContent,
  );
  expect(groupedLabels).toEqual(["Online", "Tại cửa hàng"]);
  groupedView.unmount();

  // Single-series bar chart stays in compact 2-column table layout (no redundant card labels).
  const singleBar: ChartNode = { ...barWidget, table_view: true };
  renderWidget(<ChartWidget widget={singleBar} ctx={ctx} />, () => Promise.resolve(revenueData));
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  await user.click(screen.getByRole("tab", { name: "Bảng số" }));

  const singleTable = screen.getByRole("table", { name: "Doanh thu theo ngày" });
  expect(singleTable.className).not.toContain("max-md:block");
});

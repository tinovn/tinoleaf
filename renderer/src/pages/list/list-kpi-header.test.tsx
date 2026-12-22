// Unit & integration tests for ListKpiHeader inside ListPage (schema/v1 1.20):
// - Reserves K slots in loading state from Page.list_kpis.items, formats ready values, isolates failed tiles.
// - Click-to-filter activates TableTab (`aria-pressed="true"`) and resets page=1; clicking active tile returns to all.
// - Hidden filter_tab (absent from table.tabs) displays figure without rendering as a button.
// - Request counts: 1 call to `_list-kpis/{resource}` and 0 calls to `_widgets/{chart}` on open;
//   0 extra `_list-kpis` calls on pagination, sort, search, or tab click; 1 `_widgets/{chart}` call on expand.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../../api/client";
import { createQueryClient } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { App } from "../../app";
import { createRouter } from "../../router";
import type { Boot, ChartWidgetData, ListKpisData, Page, Rows, Table } from "../../schema";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const fixture = <T,>(name: string) => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as T;
const boot = fixture<Boot>("boot.shop");
const baseListKpisPage = fixture<Page>("page.list-kpis");
const baseListKpisData = fixture<ListKpisData>("list-kpis-data");

const sampleRows: Rows = {
  data: [
    { _key: "1", _can: { update: true, delete: false }, code: "DH-001", "customer.name": "Nguyễn An", total: 250_000, status: "new" },
    { _key: "2", _can: { update: true, delete: false }, code: "DH-002", "customer.name": "Trần Bình", total: 400_000, status: "paid" },
  ],
  total: 30,
  per_page: 25,
  current_page: 1,
  last_page: 2,
  from: 1,
  to: 2,
};

const sampleChartData: ChartWidgetData = {
  labels: ["01/12", "02/12", "03/12"],
  series: [{ name: "Số đơn", color: "info", values: [4, 7, 5] }],
  summary: "16 đơn",
};

interface SetupOpts {
  path?: string;
  page?: Page;
  kpiResponse?: () => Promise<Response>;
  chartData?: ChartWidgetData;
}

function setup(opts: SetupOpts = {}) {
  const path = opts.path ?? "/admin/orders";
  window.history.replaceState(null, "", path);
  const requests: URL[] = [];
  const pageData = opts.page ?? baseListKpisPage;

  const fetchImpl = async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://panel.test");
    requests.push(url);
    if (url.pathname.endsWith("/_schema")) {
      return new Response(JSON.stringify(pageData), { status: 200 });
    }
    if (url.pathname === "/admin/_list-kpis/orders") {
      if (opts.kpiResponse) return opts.kpiResponse();
      return new Response(JSON.stringify(baseListKpisData), { status: 200 });
    }
    if (url.pathname === "/admin/_tab-counts/orders") {
      return new Response(JSON.stringify({ counts: { all: 30, pending: 12, shipping: 0 } }), { status: 200 });
    }
    if (url.pathname === "/admin/_widgets/orders-list-trend") {
      return new Response(JSON.stringify(opts.chartData ?? sampleChartData), { status: 200 });
    }
    if (url.pathname === "/admin/_rows/orders") {
      const current = Number(url.searchParams.get("page") ?? "1");
      const total = url.searchParams.get("tab") === "pending" ? 12 : sampleRows.total;
      return new Response(JSON.stringify({ ...sampleRows, total, current_page: current }), { status: 200 });
    }
    return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
  };

  const router = createRouter();
  const api = createApiClient({
    base: boot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: fetchImpl,
    cookie: () => "",
  });
  const queryClient = createQueryClient();
  render(<App boot={boot} router={router} api={api} queryClient={queryClient} />);

  return {
    router,
    requests,
    kpiCalls: () => requests.filter((u) => u.pathname === "/admin/_list-kpis/orders"),
    chartCalls: () => requests.filter((u) => u.pathname === "/admin/_widgets/orders-list-trend"),
    rowsCalls: () => requests.filter((u) => u.pathname === "/admin/_rows/orders"),
  };
}

describe("ListKpiHeader", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  it("reserves loading slots immediately and isolates failed tiles from healthy tiles", async () => {
    let resolveKpis!: (res: Response) => void;
    const kpiPromise = new Promise<Response>((res) => {
      resolveKpis = res;
    });

    setup({ kpiResponse: () => kpiPromise });

    // All 4 labels appear immediately in loading state while `_list-kpis/orders` is still in flight.
    const strip = await screen.findByRole("region", { name: "Chỉ số vận hành" });
    expect(within(strip).getByText("Chờ xử lý")).toBeTruthy();
    expect(within(strip).getByText("Đang giao")).toBeTruthy();
    expect(within(strip).getByText("Doanh thu đã thanh toán")).toBeTruthy();
    expect(within(strip).getByText("Tỷ lệ huỷ")).toBeTruthy();
    expect(within(strip).getAllByText("Đang tải").length).toBe(4);

    resolveKpis(new Response(JSON.stringify(baseListKpisData), { status: 200 }));

    // Healthy tiles render formatted values and notes; the failed tile renders isolated error text.
    expect(await within(strip).findByText("12")).toBeTruthy();
    expect(within(strip).getByText("Hôm nay: +3")).toBeTruthy();
    expect(within(strip).getByText("0")).toBeTruthy();
    expect(within(strip).getByText("140,6 tr")).toBeTruthy();
    expect(within(strip).getByText("Không tải được")).toBeTruthy();
    // Table rows remain intact below the strip.
    expect(await screen.findByText("DH-001")).toBeTruthy();
  });

  it("clicks a KPI tile to activate its filter_tab and clicks again to clear back to all, without re-fetching KPIs", async () => {
    const user = userEvent.setup();
    const { kpiCalls, chartCalls, rowsCalls } = setup({ path: "/admin/orders?page=2" });

    const strip = await screen.findByRole("region", { name: "Chỉ số vận hành" });
    expect(await within(strip).findByText("12")).toBeTruthy();
    expect(kpiCalls()).toHaveLength(1);
    expect(chartCalls()).toHaveLength(0);

    const pendingBtn = within(strip).getByRole("button", { name: /Chờ xử lý/ });
    expect(pendingBtn.getAttribute("aria-pressed")).toBe("false");

    // Click pending tile -> activates ?tab=pending, resets page=1, keeps PageHeader sub with filtered total, and does NOT re-fetch _list-kpis.
    expect(await screen.findByText("30 đơn hàng")).toBeTruthy();
    await user.click(pendingBtn);
    await waitFor(() => {
      expect(pendingBtn.getAttribute("aria-pressed")).toBe("true");
      expect(window.location.search).toContain("tab=pending");
      expect(window.location.search).not.toContain("page=2");
      expect(screen.getByText("12 đơn hàng")).toBeTruthy();
    });

    // Click again -> toggles back to all tab.
    await user.click(pendingBtn);
    await waitFor(() => {
      expect(pendingBtn.getAttribute("aria-pressed")).toBe("false");
      expect(window.location.search).not.toContain("tab=pending");
    });

    // Trigger sorting & searching -> `_rows` updates, `_list-kpis` stays at exactly 1 call!
    await user.click(screen.getByRole("button", { name: /Tổng/ }));
    const searchBox = screen.getByRole("searchbox");
    await user.type(searchBox, "DH-001");
    await waitFor(() => {
      expect(rowsCalls().length).toBeGreaterThanOrEqual(4);
    });
    expect(kpiCalls()).toHaveLength(1);
    expect(chartCalls()).toHaveLength(0);
  });

  it("keeps KPI tile non-clickable when its filter_tab is hidden from table.tabs", async () => {
    const pageWithHiddenTab: Page = {
      ...baseListKpisPage,
      table: {
        ...baseListKpisPage.table!,
        tabs: (baseListKpisPage.table!.tabs ?? []).filter((tab) => tab.slug !== "shipping") as Table["tabs"],
      },
    };
    setup({ page: pageWithHiddenTab });

    const strip = await screen.findByRole("region", { name: "Chỉ số vận hành" });
    expect(await within(strip).findByText("12")).toBeTruthy();

    // `pending` is still clickable; `shipping` is hidden from `table.tabs` so it renders figure only (not a button).
    expect(within(strip).getByRole("button", { name: /Chờ xử lý/ })).toBeTruthy();
    expect(within(strip).queryByRole("button", { name: /Đang giao/ })).toBeNull();
    expect(within(strip).getByText("Đang giao")).toBeTruthy();
    expect(within(strip).getByText("0")).toBeTruthy();
  });

  it("mounts detail chart lazily only when expanded and reuses cache on re-open", async () => {
    const user = userEvent.setup();
    const { chartCalls } = setup();

    const strip = await screen.findByRole("region", { name: "Chỉ số vận hành" });
    expect(await within(strip).findByText("12")).toBeTruthy();
    expect(chartCalls()).toHaveLength(0);

    const toggle = screen.getByRole("button", { name: "Xem biểu đồ chi tiết" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    // Expand -> fetches `_widgets/orders-list-trend` exactly once and renders chart summary.
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByText("Xu hướng đơn hàng 14 ngày")).toBeTruthy();
    expect(await screen.findByText("16 đơn")).toBeTruthy();
    expect(chartCalls()).toHaveLength(1);

    // Collapse & re-open -> reuses TanStack Query cache (still 1 call).
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByText("16 đơn")).toBeTruthy();
    expect(chartCalls()).toHaveLength(1);
  });
});

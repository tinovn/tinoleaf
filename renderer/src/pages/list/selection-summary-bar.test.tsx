// Vitest suite for the Excel-style selection summary bar (`schema/v1` 1.17):
// 1. Displays server-computed `Rows.summaries` when no row is ticked (`selected.size === 0`).
// 2. Enables row checkboxes even on tables without `bulk_actions` (without showing an empty BulkBar),
//    switches immediately on the client (zero extra `_rows` requests) to `sum` / `avg` / `min` / `max`
//    over selected rows, skips `null` cells in the `avg` denominator, and toggles full-table vs selected
//    summaries without clearing ticked rows.
// 3. Hides completely when `total === 0` or when no column declares `summaries`, and passes axe WCAG 2.2 AA.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../../api/client";
import { createQueryClient } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { App } from "../../app";
import { createRouter } from "../../router";
import type { Boot, Page, Rows } from "../../schema";

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] } },
  ): Promise<{ violations: Array<{ id: string; help: string }> }>;
};
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const fixture = <T,>(name: string) => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as T;
const boot = fixture<Boot>("boot.shop");

function buildOrdersSummaryPage(withSummaries = true): Page {
  const base = fixture<Page>("page.shop-orders-shortcuts");
  return {
    ...base,
    table: {
      ...base.table!,
      bulk_actions: undefined,
      csv_export: undefined,
      columns: [
        { type: "text", name: "code", label: "Mã đơn", mono: true, sortable: true },
        { type: "text", name: "customer.name", label: "Khách hàng" },
        {
          type: "money",
          name: "total",
          label: "Tổng tiền",
          currency: "VND",
          decimals: 0,
          sortable: true,
          summaries: withSummaries ? ["sum", "avg", "min", "max"] : undefined,
        },
        {
          type: "number",
          name: "items_count",
          label: "Số món",
          suffix: "món",
          sortable: true,
          summaries: withSummaries ? ["sum", "avg"] : undefined,
        },
      ],
    },
  };
}

const SAMPLE_ORDER_ROWS: Rows = {
  data: [
    {
      _key: "101",
      _can: { view: true, update: true, delete: false },
      code: "10482",
      "customer.name": "Lan Nguyễn",
      total: 515000,
      items_count: 4,
    },
    {
      _key: "102",
      _can: { view: true, update: true, delete: false },
      code: "10481",
      "customer.name": "Hoàng Tú",
      total: 390000,
      items_count: null,
    },
    {
      _key: "103",
      _can: { view: true, update: true, delete: false },
      code: "10480",
      "customer.name": "Mai Khanh",
      total: 265000,
      items_count: 2,
    },
  ],
  total: 128,
  per_page: 25,
  current_page: 1,
  last_page: 6,
  from: 1,
  to: 3,
  summaries: {
    total: { sum: 64250000, avg: 501953.125, min: 120000, max: 1850000 },
    items_count: { sum: 384, avg: 3.2 },
  },
};

function setupOrders({
  page = buildOrdersSummaryPage(true),
  rows = SAMPLE_ORDER_ROWS,
}: {
  page?: Page;
  rows?: Rows;
} = {}) {
  window.history.replaceState(null, "", "/admin/orders");
  const requests: URL[] = [];
  const fetch = async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://panel.test");
    requests.push(url);
    if (url.pathname.endsWith("/_schema")) {
      return new Response(JSON.stringify(page), { status: 200 });
    }
    if (url.pathname.includes("/_tab-counts/")) {
      return new Response(JSON.stringify({ counts: { all: rows.total, pending: 4, shipping: 2 } }), { status: 200 });
    }
    if (url.pathname.includes("/_views/")) {
      return new Response(JSON.stringify({ items: [], can_share: true }), { status: 200 });
    }
    return new Response(JSON.stringify(rows), { status: 200 });
  };
  const router = createRouter();
  const api = createApiClient({
    base: boot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch,
    cookie: () => "",
  });
  const view = render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);
  const rowsRequests = () => requests.filter((u) => u.pathname === "/admin/_rows/orders");
  return { ...view, rowsRequests };
}

describe("SelectionSummaryBar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("renders server summaries above pagination, switches instantly on row tick without network calls, skips null cells in average, and passes axe", async () => {
    const user = userEvent.setup();
    const { container, rowsRequests } = setupOrders();

    expect(await screen.findByText("10482")).toBeTruthy();
    const bar = screen.getByTestId("selection-summary-bar");
    expect(bar.getAttribute("aria-live")).toBe("polite");
    expect(bar.getAttribute("data-summary-mode")).toBe("all");
    expect(bar.textContent).toContain("Tổng hợp 128 đơn hàng");
    expect(bar.textContent).toContain("Tổng tiền:");
    expect(bar.textContent).toContain("Tổng");
    expect(bar.textContent).toContain("64.250.000\u00a0đ");
    expect(bar.textContent).toContain("Trung bình");
    expect(bar.textContent).toContain("501.953\u00a0đ");
    expect(bar.textContent).toContain("Thấp nhất");
    expect(bar.textContent).toContain("120.000\u00a0đ");
    expect(bar.textContent).toContain("Cao nhất");
    expect(bar.textContent).toContain("1.850.000\u00a0đ");
    expect(bar.textContent).toContain("Số món:");
    expect(bar.textContent).toContain("384\u00a0món");
    expect(bar.textContent).toContain("3,2\u00a0món");

    const initialRowFetches = rowsRequests().length;
    expect(initialRowFetches).toBe(1);

    // Table has NO bulk_actions, yet row checkboxes are enabled for Excel-style tallying.
    const table = screen.getByRole("table", { name: "Danh sách đơn hàng" });
    const rowCheckboxes = within(table).getAllByRole("checkbox");
    // 1 header select-all + 3 row checkboxes.
    expect(rowCheckboxes.length).toBe(4);

    // Tick row 1 (515.000, items_count=4) and row 2 (390.000, items_count=null).
    await user.click(rowCheckboxes[1]!);
    await user.click(rowCheckboxes[2]!);

    // Zero additional `_rows` network requests were made.
    expect(rowsRequests().length).toBe(initialRowFetches);

    // Empty BulkBar is kept hidden (`[&>[role=region]]:hidden` on the table section).
    const tableSection = table.closest("section");
    const bulkRegion = tableSection?.querySelector("[role='region']");
    expect(bulkRegion?.parentElement).toBe(tableSection);
    expect(tableSection?.className).toContain("[&>[role=region]]:hidden");

    // Summary bar immediately reflects selected rows:
    // total: sum = 905.000, avg = 452.500, min = 390.000, max = 515.000
    // items_count: row 2 is null so denominator is 1 -> sum = 4 món, avg = 4 món (not 2 món!)
    expect(bar.getAttribute("data-summary-mode")).toBe("selected");
    expect(bar.textContent).toContain("Đã chọn 2 dòng");
    expect(bar.textContent).toContain("905.000\u00a0đ");
    expect(bar.textContent).toContain("452.500\u00a0đ");
    expect(bar.textContent).toContain("390.000\u00a0đ");
    expect(bar.textContent).toContain("515.000\u00a0đ");
    expect(bar.textContent).toContain("4\u00a0món");

    const axeRes = await axe.run(container, { runOnly: { type: "tag", values: WCAG_TAGS } });
    expect(axeRes.violations).toEqual([]);

    // Clicking "Xem tổng toàn bảng" switches to server summaries without clearing ticked rows or fetching.
    await user.click(within(bar).getByRole("button", { name: "Xem tổng toàn bảng" }));
    expect(bar.getAttribute("data-summary-mode")).toBe("all");
    expect(bar.textContent).toContain("Tổng hợp 128 đơn hàng");
    expect(bar.textContent).toContain("64.250.000\u00a0đ");
    expect((rowCheckboxes[1] as HTMLInputElement).checked).toBe(true);
    expect((rowCheckboxes[2] as HTMLInputElement).checked).toBe(true);
    expect(rowsRequests().length).toBe(initialRowFetches);

    // Button turns into "Xem tổng đã chọn" to switch back to selected totals.
    await user.click(within(bar).getByRole("button", { name: "Xem tổng đã chọn" }));
    expect(bar.getAttribute("data-summary-mode")).toBe("selected");
    expect(bar.textContent).toContain("Đã chọn 2 dòng");
    expect(bar.textContent).toContain("905.000\u00a0đ");
    expect(rowsRequests().length).toBe(initialRowFetches);

    // Peeking full table again, then unticking one row returns automatically to selected mode.
    await user.click(within(bar).getByRole("button", { name: "Xem tổng toàn bảng" }));
    expect(bar.getAttribute("data-summary-mode")).toBe("all");
    await user.click(rowCheckboxes[2]!);
    expect(bar.getAttribute("data-summary-mode")).toBe("selected");
    expect(bar.textContent).toContain("Đã chọn 1 dòng");
    expect(bar.textContent).toContain("515.000\u00a0đ");
    expect((rowCheckboxes[1] as HTMLInputElement).checked).toBe(true);
    expect((rowCheckboxes[2] as HTMLInputElement).checked).toBe(false);

    // Re-ticking row 2 stays in selected mode (no stale peek state for the same key set).
    await user.click(rowCheckboxes[2]!);
    expect(bar.getAttribute("data-summary-mode")).toBe("selected");
    expect(bar.textContent).toContain("Đã chọn 2 dòng");

    // Unticking all rows returns to full-table summary with no toggle button.
    await user.click(rowCheckboxes[1]!);
    await user.click(rowCheckboxes[2]!);
    expect(bar.getAttribute("data-summary-mode")).toBe("all");
    expect(bar.textContent).toContain("Tổng hợp 128 đơn hàng");
    expect(within(bar).queryByRole("button")).toBeNull();
    expect(rowsRequests().length).toBe(initialRowFetches);
  });

  it("keeps ticked rows and bulk actions bar intact when toggling full-table summary", async () => {
    const user = userEvent.setup();
    const base = buildOrdersSummaryPage(true);
    const pageWithBulk: Page = {
      ...base,
      table: {
        ...base.table!,
        bulk_actions: [{ type: "bulk_delete" }],
      },
    };
    const rowsWithDelete: Rows = {
      ...SAMPLE_ORDER_ROWS,
      data: SAMPLE_ORDER_ROWS.data.map((r) => ({ ...r, _can: { view: true, update: true, delete: true } })),
    };

    setupOrders({ page: pageWithBulk, rows: rowsWithDelete });
    expect(await screen.findByText("10482")).toBeTruthy();

    const table = screen.getByRole("table", { name: "Danh sách đơn hàng" });
    const rowCheckboxes = within(table).getAllByRole("checkbox");
    await user.click(rowCheckboxes[1]!);

    const bar = screen.getByTestId("selection-summary-bar");
    expect(bar.getAttribute("data-summary-mode")).toBe("selected");
    expect(screen.getByRole("button", { name: "Xóa đã chọn" })).toBeTruthy();

    await user.click(within(bar).getByRole("button", { name: "Xem tổng toàn bảng" }));
    expect(bar.getAttribute("data-summary-mode")).toBe("all");
    expect((rowCheckboxes[1] as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("button", { name: "Xóa đã chọn" })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: "Xem tổng đã chọn" })).toBeTruthy();
  });

  it("hides completely when total is 0 or when no column declares summaries", async () => {
    const emptyRender = setupOrders({
      rows: { data: [], total: 0, per_page: 25, current_page: 1, last_page: 1, from: null, to: null },
    });
    expect(await screen.findByText(/Chưa có/)).toBeTruthy();
    expect(screen.queryByTestId("selection-summary-bar")).toBeNull();
    emptyRender.unmount();

    setupOrders({
      page: buildOrdersSummaryPage(false),
      rows: { ...SAMPLE_ORDER_ROWS, summaries: undefined },
    });
    expect(await screen.findByText("10482")).toBeTruthy();
    expect(screen.queryByTestId("selection-summary-bar")).toBeNull();
    const table = screen.getByRole("table", { name: "Danh sách đơn hàng" });
    expect(within(table).queryAllByRole("checkbox").length).toBe(0);
  });
});

// Compact select filters (`FilterBar.collapseSelects` + `collapsedCount`) on list pages and relation tables:
// - 2+ select filters collapse into the "Bộ lọc" button with count of selects differing from their defaults.
// - 1 select filter stays inline on the filter row (no "Bộ lọc" button).
// - Chips stay inline and do not affect `collapsedCount`.
// - Changing a select inside the panel updates the URL / `_rows`, and "Xoá lọc" resets to defaults.
// - RelationTable shares the same collapsed-select behavior with local state (parent URL untouched).
// - Axe WCAG 2.2 AA passes with the filter panel open.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { createApiClient } from "../../api/client";
import { ApiContext, createQueryClient } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { TextProvider } from "../../i18n";
import { getLocaleUiLabels } from "../../i18n/registry";
import type { Page, RecordData, Rows, Table } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";
import { Button, TinoUIProvider } from "../../tino-ui";
import { loadDateTimePanels } from "../../tino-ui/components/datetime-panels-loader";
import { ListFilters } from "./list-filters";
import type { ListState } from "./use-list-params";

await loadDateTimePanels();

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

async function expectNoAxeViolations(root: Element, name: string) {
  const results = await axe.run(root, {
    runOnly: { type: "tag", values: WCAG_TAGS },
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

function twoDefaultSelectsOrdersPage(): Page {
  const page = structuredClone(fixture("page.shop-orders-filter-defaults")) as Page;
  // Remove `display: "chips"` from status so both `status` (default: "pending") and `paid` (default: false)
  // are dropdown selects, triggering `collapseSelects`.
  page.table!.filters = (page.table!.filters ?? []).map((f) =>
    f.type === "select" && f.name === "status" ? { ...f, display: undefined } : f,
  );
  return page;
}

function oneSelectProductsPage(): Page {
  const page = structuredClone(fixture("page.shop-products-list")) as Page;
  page.table!.filters = (page.table!.filters ?? []).slice(0, 1);
  return page;
}

function chipsPlusTwoSelectsOrdersPage(): Page {
  const page = structuredClone(fixture("page.shop-orders-filter-defaults")) as Page;
  page.table!.filters = [
    ...(page.table!.filters ?? []),
    {
      type: "select",
      name: "channel",
      label: "Kênh bán",
      options: [
        { value: "web", label: "Website" },
        { value: "pos", label: "Quầy tại tiệm" },
      ],
    },
  ];
  return page;
}

function relationWithFiltersPage(filterCount: 1 | 2): Page {
  const page = structuredClone(fixture("page.shop-customer-relations")) as Page;
  const filters =
    filterCount === 1
      ? [
          {
            type: "select" as const,
            name: "status",
            label: "Trạng thái",
            options: [
              { value: "new", label: "Chờ xử lý" },
              { value: "paid", label: "Đã thanh toán" },
            ],
          },
        ]
      : [
          {
            type: "select" as const,
            name: "status",
            label: "Trạng thái",
            default: "paid",
            options: [
              { value: "new", label: "Chờ xử lý" },
              { value: "paid", label: "Đã thanh toán" },
            ],
          },
          {
            type: "ternary" as const,
            name: "priority",
            label: "Ưu tiên",
            true_label: "Gấp",
            false_label: "Thường",
          },
        ];
  page.relations![0]!.table.filters = filters;
  return page;
}

function customerOrderRows(): Rows {
  return {
    current_page: 1,
    data: [
      {
        _key: "101",
        _can: { view: true, update: true, delete: true },
        code: "DH-10482",
        total: 450000,
        status: "paid",
        placed_at: "2026-12-14T02:30:00Z",
      },
    ],
    from: 1,
    to: 1,
    last_page: 1,
    per_page: 10,
    total: 1,
  };
}

afterEach(() => {
  window.localStorage.clear();
});

describe("ListFilters compact selects (collapseSelects & collapsedCount)", () => {
  it("collapses 2+ selects into the Bộ lọc button with count excluding defaults and resets back to defaults", async () => {
    const user = userEvent.setup();
    const pageDoc = twoDefaultSelectsOrdersPage();
    const routes: Route[] = [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
          ? json(pageDoc)
          : undefined,
      (req) => (req.url.pathname === "/admin/_rows/orders" ? json(fixture("rows.shop-orders")) : undefined),
    ];

    const { router } = renderPanel("/admin/orders", routes);
    expect(await screen.findByText("10482")).toBeTruthy();
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false"));

    // Both selects equal their defaults -> collapsedCount is 0 (button has no badge), while active strip still shows defaults.
    const filterButton = screen.getByRole("button", { name: "Bộ lọc" });
    expect(filterButton.textContent?.trim()).toBe("Bộ lọc");
    expect(screen.queryByRole("combobox", { name: "Trạng thái" })).toBeNull();
    expect(screen.getByText("Trạng thái: Chờ xác nhận")).toBeTruthy();
    expect(screen.getByText("Thanh toán: Chưa thanh toán")).toBeTruthy();

    // Open panel and change `status` away from default -> count becomes 1 and URL updates.
    await user.click(filterButton);
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Trạng thái" }), "done");
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=done&filter%5Bpaid%5D=false"));
    expect(screen.getByRole("button", { name: "Bộ lọc 1" })).toBeTruthy();

    // Clear `paid` away from its default (`false` -> `""`) -> count becomes 2 and URL keeps empty `filter[paid]=`.
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Thanh toán" }), "");
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=done&filter%5Bpaid%5D="));
    expect(screen.getByRole("button", { name: "Bộ lọc 2" })).toBeTruthy();

    // Clicking "Xoá lọc" inside the panel restores defaults and resets count to 0.
    await user.click(within(dialog).getByRole("button", { name: "Xóa lọc" }));
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false"));
    expect(screen.getByRole("button", { name: "Bộ lọc" }).textContent?.trim()).toBe("Bộ lọc");
  });

  it("keeps 1 select inline on the row with no Bộ lọc button", async () => {
    const pageDoc = oneSelectProductsPage();
    renderPanel("/admin/products", [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products"
          ? json(pageDoc)
          : undefined,
    ]);

    expect(await screen.findByText("Croissant bơ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Bộ lọc/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Danh mục" })).toBeTruthy();
  });

  it("keeps chips inline and excludes them from collapsedCount when 2+ selects are also present", async () => {
    const user = userEvent.setup();
    const pageDoc = chipsPlusTwoSelectsOrdersPage();
    const routes: Route[] = [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
          ? json(pageDoc)
          : undefined,
      (req) => (req.url.pathname === "/admin/_rows/orders" ? json(fixture("rows.shop-orders")) : undefined),
    ];

    renderPanel("/admin/orders", routes);
    expect(await screen.findByText("10482")).toBeTruthy();

    // Chips stay visible on the row; changing chip does not affect collapsedCount (stays 0).
    const statusChips = screen.getByRole("group", { name: "Trạng thái" });
    await user.click(within(statusChips).getByRole("button", { name: "Hoàn tất" }));
    expect(screen.getByRole("button", { name: "Bộ lọc" }).textContent?.trim()).toBe("Bộ lọc");

    // Changing one collapsed select increments collapsedCount to 1.
    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Kênh bán" }), "web");
    expect(screen.getByRole("button", { name: "Bộ lọc 1" })).toBeTruthy();
  });

  it("collapses 2+ selects inside RelationTable and keeps 1 select inline without altering parent URL", async () => {
    const user = userEvent.setup();
    const customerRec: RecordData = {
      key: "1",
      data: { name: "Lan Nguyễn", email: "lan@example.com", phone: "0901234567" },
      can: { update: true, delete: false },
    };

    const twoFilterRoutes: Route[] = [
      (req) => (req.url.pathname === "/admin/_schema" ? json(relationWithFiltersPage(2)) : undefined),
      (req) => (req.url.pathname === "/admin/_records/customers/1" ? json(customerRec) : undefined),
      (req) => (req.url.pathname === "/admin/_relations/customers/1/orders/_rows" ? json(customerOrderRows()) : undefined),
    ];

    const collapsed = renderPanel("/admin/customers/1/edit", twoFilterRoutes);
    expect(await screen.findByText("DH-10482")).toBeTruthy();

    // Initial request uses default `status=paid`; button count is 0.
    expect(
      collapsed
        .sent("GET", "_relations/customers/1/orders/_rows")
        .some((r) => r.url.searchParams.get("filter[status]") === "paid"),
    ).toBe(true);
    const btn = screen.getByRole("button", { name: "Bộ lọc" });
    expect(btn.textContent?.trim()).toBe("Bộ lọc");

    await user.click(btn);
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Ưu tiên" }), "true");
    await waitFor(() =>
      expect(
        collapsed
          .sent("GET", "_relations/customers/1/orders/_rows")
          .some((r) => r.url.searchParams.get("filter[priority]") === "true"),
      ).toBe(true),
    );
    expect(screen.getByRole("button", { name: "Bộ lọc 1" })).toBeTruthy();
    expect(window.location.search).toBe("");

    await user.click(within(dialog).getByRole("button", { name: "Xóa lọc" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Bộ lọc" }).textContent?.trim()).toBe("Bộ lọc"));
    collapsed.unmount();

    // RelationTable with 1 select filter keeps it inline.
    const oneFilterRoutes: Route[] = [
      (req) => (req.url.pathname === "/admin/_schema" ? json(relationWithFiltersPage(1)) : undefined),
      (req) => (req.url.pathname === "/admin/_records/customers/1" ? json(customerRec) : undefined),
      (req) => (req.url.pathname === "/admin/_relations/customers/1/orders/_rows" ? json(customerOrderRows()) : undefined),
    ];
    renderPanel("/admin/customers/1/edit", oneFilterRoutes);
    expect(await screen.findByText("DH-10482")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Bộ lọc/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Trạng thái" })).toBeTruthy();
  });

  it("passes axe WCAG 2.2 AA with the Bộ lọc popover open", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products");
    expect(await screen.findByText("Croissant bơ")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    expect(screen.getByRole("dialog", { name: "Bộ lọc" })).toBeTruthy();
    await expectNoAxeViolations(document.body, "Product list with collapsed filter popover open");
  }, 15_000);
});

describe("DateRangeFilter and SentenceFilterBuilder (schema v1.15)", () => {
  function advancedOrdersPage(): Page {
    return structuredClone(fixture("page.shop-orders-advanced-filters")) as Page;
  }

  it("renders DateRangeFilter inline with presets, open/closed range chips, and updates _rows", async () => {
    const user = userEvent.setup();
    const pageDoc = advancedOrdersPage();
    const routes: Route[] = [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
          ? json(pageDoc)
          : undefined,
      (req) => (req.url.pathname === "/admin/_rows/orders" ? json(fixture("rows.shop-orders")) : undefined),
    ];

    const panel = renderPanel("/admin/orders?filter%5Bplaced_at%5D=2026-12-01..2026-12-22", routes);
    expect(await screen.findByText("10482")).toBeTruthy();
    expect(screen.getByText("Ngày đặt: 01/12/2026 – 22/12/2026")).toBeTruthy();
    expect(
      panel
        .sent("GET", "_rows/orders")
        .some((r) => r.url.searchParams.get("filter[placed_at]") === "2026-12-01..2026-12-22"),
    ).toBe(true);

    // Quick preset selector updates URL and sends a fresh _rows request.
    const presetSelect = screen.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" });
    await user.selectOptions(presetSelect, "7d");
    await waitFor(() => expect(panel.router.current()).toMatch(/filter%5Bplaced_at%5D=\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}/));

    // Typing an open-ended start date ("10/12/2026" .. "") updates URL to `2026-12-10..` and shows "Ngày đặt: từ 10/12/2026".
    const rangeGroup = screen.getByRole("group", { name: "Ngày đặt" });
    const toInput = within(rangeGroup).getByRole("textbox", { name: "Đến ngày" });
    const fromInput = within(rangeGroup).getByRole("textbox", { name: "Từ ngày" });
    await user.clear(toInput);
    await user.tab();
    await user.clear(fromInput);
    await user.type(fromInput, "10/12/2026{Enter}");
    await waitFor(() => expect(panel.router.current()).toBe("/admin/orders?filter%5Bplaced_at%5D=2026-12-10.."));
    expect(screen.getByText("Ngày đặt: từ 10/12/2026")).toBeTruthy();

    // Removing the chip clears filter[placed_at].
    await user.click(screen.getByRole("button", { name: "Bỏ lọc Ngày đặt: từ 10/12/2026" }));
    await waitFor(() => expect(panel.router.current()).toBe("/admin/orders"));
  });

  it("sends only the operator and the number of days for conditions relative to today", async () => {
    const user = userEvent.setup();
    const pageDoc = advancedOrdersPage();
    const panel = renderPanel("/admin/orders", [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
          ? json(pageDoc)
          : undefined,
      (req) => (req.url.pathname === "/admin/_rows/orders" ? json(fixture("rows.shop-orders")) : undefined),
    ]);
    expect(await screen.findByText("10482")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    const select = (name: string) => within(dialog).getByRole("combobox", { name });

    await user.click(await within(dialog).findByRole("button", { name: "Thêm điều kiện" }));
    await user.selectOptions(select("Trường điều kiện 1"), "placed_at");
    await user.selectOptions(select("Toán tử điều kiện 1"), "trong N ngày tới");
    const days = within(dialog).getByRole("textbox", { name: "Giá trị điều kiện 1" }) as HTMLInputElement;
    expect(days.value).toBe("7");
    await user.clear(days);
    await user.type(days, "0");
    await user.click(within(dialog).getByRole("button", { name: "Áp dụng" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Điền đủ giá trị hợp lệ trước khi áp dụng.");
    await user.clear(days);
    await user.type(days, "30");

    await user.click(within(dialog).getByRole("button", { name: "Thêm điều kiện" }));
    await user.selectOptions(select("Trường điều kiện 2"), "placed_at");
    const labels = Array.from((select("Toán tử điều kiện 2") as HTMLSelectElement).options).map((o) => o.text);
    expect(labels).toEqual(expect.arrayContaining(["hôm nay", "đã qua", "sắp tới", "trong N ngày tới"]));
    await user.selectOptions(select("Toán tử điều kiện 2"), "đã qua");
    expect(within(dialog).queryByRole("textbox", { name: "Giá trị điều kiện 2" })).toBeNull();
    await expectNoAxeViolations(document.body, "Conditions relative to today");

    await user.click(within(dialog).getByRole("button", { name: "Áp dụng" }));
    const rules = JSON.stringify({
      match: "all",
      rules: [
        { field: "placed_at", op: "next_days", value: 30 },
        { field: "placed_at", op: "past" },
      ],
    });
    await waitFor(() =>
      expect(panel.sent("GET", "_rows/orders").some((r) => r.url.searchParams.get("rules") === rules)).toBe(true),
    );
    expect(screen.getByText(/trong 30 ngày tới$/)).toBeTruthy();
    expect(screen.getByText(/\S đã qua$/)).toBeTruthy();
  });

  it("builds Vietnamese sentence conditions, resets operator when field changes, removes individual chips, and passes axe", async () => {
    const user = userEvent.setup();
    const pageDoc = advancedOrdersPage();
    const routes: Route[] = [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
          ? json(pageDoc)
          : undefined,
      (req) => (req.url.pathname === "/admin/_rows/orders" ? json(fixture("rows.shop-orders")) : undefined),
    ];

    const panel = renderPanel("/admin/orders", routes);
    expect(await screen.findByText("10482")).toBeTruthy();

    // Open "Bộ lọc" popover containing the sentence filter builder.
    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    expect(await within(dialog).findByText("Đơn hàng khớp")).toBeTruthy();

    // Add condition 1: pick "Ghi chú" + "chứa", then switch field to "Tổng tiền" -> operator resets to valid money op ("eq").
    await user.click(within(dialog).getByRole("button", { name: "Thêm điều kiện" }));
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Trường điều kiện 1" }), "note");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Toán tử điều kiện 1" }), "contains");
    expect((within(dialog).getByRole("combobox", { name: "Toán tử điều kiện 1" }) as HTMLSelectElement).value).toBe(
      "contains",
    );

    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Trường điều kiện 1" }), "total");
    const op1 = within(dialog).getByRole("combobox", { name: "Toán tử điều kiện 1" }) as HTMLSelectElement;
    expect(op1.value).toBe("eq");
    expect(Array.from(op1.options).map((o) => o.value)).not.toContain("contains");

    await user.selectOptions(op1, "gte");
    const val1 = within(dialog).getByRole("textbox", { name: "Giá trị điều kiện 1" });
    await user.type(val1, "200000");

    // Add condition 2: "Trạng thái" "là" "Mới" ("new"), joined by "và".
    await user.click(within(dialog).getByRole("button", { name: "Thêm điều kiện" }));
    expect(within(dialog).getByText("và")).toBeTruthy();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Trường điều kiện 2" }), "status");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Giá trị điều kiện 2" }), "new");

    // Axe WCAG 2.2 AA check with active sentence rows open inside the popover.
    await expectNoAxeViolations(document.body, "Orders list with sentence filter builder open");

    // Apply conditions -> URL and _rows get ?rules=..., button badge shows "Bộ lọc 2", natural chips render.
    await user.click(within(dialog).getByRole("button", { name: "Áp dụng" }));
    const expectedTwoRules = JSON.stringify({
      match: "all",
      rules: [
        { field: "total", op: "gte", value: 200000 },
        { field: "status", op: "eq", value: "new" },
      ],
    });
    await waitFor(() =>
      expect(
        panel
          .sent("GET", "_rows/orders")
          .some((r) => r.url.searchParams.get("rules") === expectedTwoRules),
      ).toBe(true,
    ));
    expect(screen.getByRole("button", { name: "Bộ lọc 2" })).toBeTruthy();
    expect(screen.getByText("Tổng ≥ 200.000 đ")).toBeTruthy();
    expect(screen.getByText("Trạng thái là Chờ xử lý")).toBeTruthy();

    // Clicking × on the first rule chip removes ONLY that rule, updates URL, and triggers a fresh _rows request.
    const expectedRemaining = JSON.stringify({
      match: "all",
      rules: [{ field: "status", op: "eq", value: "new" }],
    });
    await user.click(screen.getByRole("button", { name: "Bỏ lọc Tổng ≥ 200.000 đ" }));
    await waitFor(() =>
      expect(
        panel
          .sent("GET", "_rows/orders")
          .some((r) => r.url.searchParams.get("rules") === expectedRemaining),
      ).toBe(true),
    );
    expect(screen.queryByText("Tổng ≥ 200.000 đ")).toBeNull();
    expect(screen.getByText("Trạng thái là Chờ xử lý")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bộ lọc 1" })).toBeTruthy();

    // Clicking × on the last remaining rule chip clears ?rules completely.
    await user.click(screen.getByRole("button", { name: "Bỏ lọc Trạng thái là Chờ xử lý" }));
    await waitFor(() => expect(panel.router.current()).toBe("/admin/orders"));
    expect(screen.getByRole("button", { name: "Bộ lọc" }).textContent?.trim()).toBe("Bộ lọc");
  }, 20_000);

  it("shows visible DateRangeFilter label, uses wide popover without duplicate clear button, and keeps trailing slot in visual Tab order", async () => {
    const user = userEvent.setup();
    const pageDoc = advancedOrdersPage();
    const table = pageDoc.table!;
    const state: ListState = {
      q: "",
      filters: { placed_at: "2026-12-16..2026-12-22" },
      sort: null,
      page: 1,
      pageSize: 25,
      cursor: null,
      rules: {
        match: "all",
        rules: [{ field: "total", op: "gte", value: 200000 }],
      },
    };
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
      fetch: async () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
      cookie: () => "",
    });

    const { unmount } = render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <TinoUIProvider labels={getLocaleUiLabels("vi")}>
            <TextProvider locale="vi">
              <ListFilters
                resource="orders"
                label="Đơn hàng"
                locale="vi"
                timezone="Asia/Ho_Chi_Minh"
                table={table}
                state={state}
                setState={() => {}}
                trailing={<Button kind="secondary">Tùy chỉnh bảng</Button>}
              />
            </TextProvider>
          </TinoUIProvider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );

    // 1. With presets the select says the name, so no label stands beside it; both controls keep their accessible names.
    expect(screen.queryByText("Ngày đặt", { exact: true })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Ngày đặt" })).toBeTruthy();

    // 2. Trailing slot sits on the primary row right after SearchBox and "Bộ lọc", BEFORE chips, date range, and active strip.
    const searchEl = screen.getByRole("searchbox");
    const filterBtn = screen.getByRole("button", { name: "Bộ lọc 1" });
    const trailingBtn = screen.getByRole("button", { name: "Tùy chỉnh bảng" });
    const statusChips = screen.getByRole("group", { name: "Trạng thái" });
    const dateRangeGroup = screen.getByRole("group", { name: "Ngày đặt" });
    const clearAllBtn = screen.getByRole("button", { name: "Xóa lọc" });

    expect(searchEl.compareDocumentPosition(filterBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filterBtn.compareDocumentPosition(trailingBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trailingBtn.compareDocumentPosition(statusChips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(statusChips.compareDocumentPosition(dateRangeGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dateRangeGroup.compareDocumentPosition(clearAllBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // 3. Opening "Bộ lọc" popover with advanced_filters uses the wide popover and exposes ONLY "Xoá điều kiện" (no duplicate "Xoá lọc").
    await user.click(filterBtn);
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    expect(dialog.className).toContain("w-[640px]");
    expect(dialog.className).toContain("max-w-[calc(100vw-2rem)]");
    expect(within(dialog).getByRole("button", { name: "Xóa điều kiện" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Xóa lọc" })).toBeNull();
    unmount();

    // 4. Trailing slot still renders when the table has zero search/filter controls.
    const plainTable: Table = {
      columns: [{ type: "text", name: "code", label: "Mã" }],
    };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <TinoUIProvider>
            <TextProvider locale="vi">
              <ListFilters
                resource="plain"
                label="Mục"
                locale="vi"
                table={plainTable}
                state={{ q: "", filters: {}, sort: null, page: 1, pageSize: 25, cursor: null }}
                setState={() => {}}
                trailing={<Button kind="secondary">Tùy chỉnh bảng</Button>}
              />
            </TextProvider>
          </TinoUIProvider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Tùy chỉnh bảng" })).toBeTruthy();
  });
});

describe("Table.searchable (schema/v1 1.22)", () => {
  it("shows the search box although no column is searchable, and sends ?q=", async () => {
    const user = userEvent.setup();
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    for (const column of page.table!.columns) delete column.searchable;
    page.table!.filters = [];
    const open = () =>
      renderPanel("/admin/products", [
        ({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined),
      ]);

    const without = open();
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    expect(screen.queryByRole("searchbox")).toBeNull();
    without.unmount();

    page.table!.searchable = true;
    const { router } = open();
    const box = await screen.findByRole("searchbox");
    expect(box.getAttribute("placeholder")).toBe("Tìm trong danh sách");
    await user.type(box, "banh");
    await waitFor(() => expect(router.current()).toBe("/admin/products?q=banh"));
  });

  it("shows the table's own text in the search box", async () => {
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    page.table!.search_placeholder = "Tìm tên bánh, mã";
    renderPanel("/admin/products", [({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined)]);
    expect((await screen.findByRole("searchbox")).getAttribute("placeholder")).toBe("Tìm tên bánh, mã");
  });
});

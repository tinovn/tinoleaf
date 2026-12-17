// Compact select filters (`FilterBar.collapseSelects` + `collapsedCount`) on list pages and relation tables:
// - 2+ select filters collapse into the "Bộ lọc" button with count of selects differing from their defaults.
// - 1 select filter stays inline on the filter row (no "Bộ lọc" button).
// - Chips stay inline and do not affect `collapsedCount`.
// - Changing a select inside the panel updates the URL / `_rows`, and "Xoá lọc" resets to defaults.
// - RelationTable shares the same collapsed-select behavior with local state (parent URL untouched).
// - Axe WCAG 2.2 AA passes with the filter panel open.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Page, RecordData, Rows } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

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
    await user.click(within(dialog).getByRole("button", { name: "Xoá lọc" }));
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

    await user.click(within(dialog).getByRole("button", { name: "Xoá lọc" }));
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

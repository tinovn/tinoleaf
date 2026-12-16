// Accessibility (axe-core WCAG 2.2 AA) checks for v1.10 UI additions:
// - Frame with custom `chrome_color` in light and dark modes (sidebar, topbar, staff badge, env chip, panel switcher).
// - Edit page header with link action (`page.shop-products-edit-link-action`).
// - Row dropdown menu open with a link menuitem (`page.shop-orders-row-link-action` + `rows.shop-orders-action-urls`).
// - Empty state with primary link action button (`page.shop-products-view-tags-empty-action`).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { clearBrandColor } from "./brand/brand-tokens";
import { clearChromeColor } from "./brand/chrome-tokens";
import type { Boot, InfolistRecord, Page, RecordData, Rows } from "./schema";
import { fixture, json, renderPanel } from "./test-utils/render-panel";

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
    // jsdom has no layout/canvas pixel rendering for computed color contrast; contrast math is verified in chrome-tokens.test.tsx.
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  clearBrandColor();
  clearChromeColor();
});

describe("v1.10 axe accessibility", () => {
  it("panel frame with chrome_color passes axe in light and dark modes", async () => {
    const user = userEvent.setup();
    const warehouseBoot = fixture("boot.shop-warehouse-chrome") as Boot;
    const staffBoot: Boot = {
      ...warehouseBoot,
      panel: {
        ...warehouseBoot.panel,
        area: "staff",
        environment_label: "Sản xuất",
      },
    };
    const dash = fixture("page.shop-dashboard") as Page;
    const staffDash: Page = {
      ...dash,
      panel: staffBoot.panel,
      panels: [
        { id: "admin", name: "Shop", path: "/admin" },
        { id: "warehouse", name: "Bếp & Kho", path: "/warehouse", current: true },
      ],
    };

    const view = renderPanel(
      "/warehouse",
      [
        (r) => {
          if (r.url.pathname === "/warehouse/_me") return json(fixture("me.admin"));
          if (r.url.pathname === "/warehouse/_schema") return json(staffDash);
          if (r.url.pathname === "/warehouse/_widgets/tong-quan") return json(fixture("stats-data.shop"));
          if (r.url.pathname === "/warehouse/_widgets/don-moi-nhat") return json(fixture("table-widget-data.shop-orders"));
          return undefined;
        },
      ],
      staffBoot,
    );

    await screen.findByRole("navigation");
    await expectNoAxeViolations(view.container, "Chrome frame (light)");

    await user.click(screen.getByRole("button", { name: "Chuyển sang giao diện tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await expectNoAxeViolations(view.container, "Chrome frame (dark)");
  }, 15_000);

  it("edit page header with link action passes axe", async () => {
    const editPage = fixture("page.shop-products-edit-link-action") as Page;
    const record = fixture("record.shop-product") as RecordData;

    const view = renderPanel("/admin/products/1/edit", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(editPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_records/products/1") return json(record);
        return undefined;
      },
    ]);

    await screen.findByRole("link", { name: "Xem danh mục" });
    await expectNoAxeViolations(view.container, "Header link action on FormPage");
  }, 15_000);

  it("open row dropdown menu with link menuitem passes axe", async () => {
    const user = userEvent.setup();
    const ordersPage = fixture("page.shop-orders-row-link-action") as Page;
    const orderRows = fixture("rows.shop-orders-action-urls") as Rows;

    renderPanel("/admin/orders", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(ordersPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/orders") return json(orderRows);
        return undefined;
      },
    ]);

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await screen.findByRole("menuitem", { name: "Xem khách hàng (mở trong thẻ mới)" });
    await expectNoAxeViolations(document.body, "Row menu open with link menuitem");
  }, 15_000);

  it("empty state with primary link action button passes axe", async () => {
    const productView = fixture("page.shop-products-view-tags-empty-action") as Page;
    const infolistRecord: InfolistRecord = {
      key: "1",
      can: { update: true, delete: false },
      data: { name: "Croissant bơ", sku: "BN-0007", price: 35000 },
    };
    const emptyRows: Rows = {
      current_page: 1,
      data: [],
      from: null,
      last_page: 1,
      per_page: 10,
      to: null,
      total: 0,
    };

    const view = renderPanel("/admin/products/1", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(productView);
        if (r.method === "GET" && r.url.pathname === "/admin/_infolist/products/1") return json(infolistRecord);
        if (r.method === "GET" && r.url.pathname === "/admin/_relations/products/1/tags/_rows") {
          return json(emptyRows);
        }
        return undefined;
      },
    ]);

    await screen.findByRole("link", { name: "Xem danh sách nhãn" });
    await expectNoAxeViolations(view.container, "Relation empty state with action link");
  }, 15_000);
});

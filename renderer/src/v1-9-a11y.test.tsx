// Accessibility (axe-core WCAG 2.2 AA) checks for v1.9 UI additions:
// - Dependent `Select` and `MultiSelect` (`options_from_server: true`) in open and loading states (scanning
//   `document.body` so the floating portal listbox is validated alongside its combobox).
// - DataTable with linked `TextColumn` (`page.shop-orders-link-column` + `rows.shop-orders-links`) and ViewPage
//   with download `TextEntry` (`page.shop-product-view-download` + `infolist-record.shop-product-download`).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { InfolistRecord, Options, Page, RecordData, Rows } from "./schema";
import { fixture, json, renderPanel, type Route } from "./test-utils/render-panel";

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
    // jsdom has no layout/canvas pixel rendering for computed color contrast; visual contrast uses tino-ui tokens.
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

describe("v1.9 axe accessibility", () => {
  it("dependent Select and MultiSelect pass axe when loading and open with choices", async () => {
    const user = userEvent.setup();
    const page: Page = {
      schema: 1,
      panel: {
        id: "admin",
        path: "/admin",
        brand: { name: "Tiệm bánh Lá" },
        locale: "vi",
        timezone: "Asia/Ho_Chi_Minh",
      },
      navigation: [],
      page: {
        kind: "create",
        title: "Tạo sản phẩm",
        resource: { slug: "products", label: "Sản phẩm", singular_label: "sản phẩm" },
        can: { create: true, update: true, delete: false },
      },
      form: {
        columns: 2,
        sections: [
          {
            title: "Lựa chọn phụ thuộc",
            fields: [
              {
                type: "select",
                name: "group",
                label: "Nhóm lựa chọn",
                options: [{ value: "size", label: "Kích cỡ" }],
                default: "size",
              },
              {
                type: "select",
                name: "choice",
                label: "Giá trị phụ thuộc",
                options_from_server: true,
                depends_on: ["group"],
              },
              {
                type: "multi_select",
                name: "choices",
                label: "Nhiều giá trị phụ thuộc",
                options_from_server: true,
                depends_on: ["group"],
              },
            ],
          },
        ],
      },
    };

    let resolveSelect!: (res: Response) => void;
    let resolveMulti!: (res: Response) => void;
    const routes: Route[] = [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(page);
        if (r.method === "POST" && r.url.pathname === "/admin/_options/products/choice") {
          return new Promise<Response>((res) => {
            resolveSelect = res;
          }) as unknown as Response;
        }
        if (r.method === "POST" && r.url.pathname === "/admin/_options/products/choices") {
          return new Promise<Response>((res) => {
            resolveMulti = res;
          }) as unknown as Response;
        }
        return undefined;
      },
    ];

    renderPanel("/admin/products/create", routes);

    // Select: open + loading, then open + loaded choices.
    const selectInput = await screen.findByRole("combobox", { name: "Giá trị phụ thuộc" });
    await user.click(selectInput);
    await screen.findByRole("status");
    await expectNoAxeViolations(document.body, "Dependent Select loading");

    resolveSelect(
      json({
        data: [
          { value: "20cm", label: "20 cm (tiêu chuẩn)" },
          { value: "24cm", label: "24 cm (gia đình)" },
        ],
      } satisfies Options),
    );
    await screen.findByRole("option", { name: "20 cm (tiêu chuẩn)" });
    await expectNoAxeViolations(document.body, "Dependent Select open with choices");
    await user.keyboard("{Escape}");

    // MultiSelect: open + loading, then open + loaded choices.
    const multiInput = screen.getByRole("combobox", { name: "Nhiều giá trị phụ thuộc" });
    await user.click(multiInput);
    await screen.findByRole("status");
    await expectNoAxeViolations(document.body, "Dependent MultiSelect loading");

    resolveMulti(
      json({
        data: [
          { value: "milk", label: "Sữa" },
          { value: "egg", label: "Trứng" },
        ],
      } satisfies Options),
    );
    await screen.findByRole("option", { name: "Sữa" });
    await expectNoAxeViolations(document.body, "Dependent MultiSelect open with choices");
  }, 15_000);

  it("Repeater with dependent Select passes axe", async () => {
    const user = userEvent.setup();
    const depPage = fixture("page.shop-products-edit-dependent-options") as Page;
    const record = fixture("record.shop-product-option-groups") as RecordData;

    renderPanel("/admin/products/1/edit", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(depPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_records/products/1") return json(record);
        if (r.method === "POST" && r.url.pathname.startsWith("/admin/_options/products/")) {
          return json({ data: [{ value: "size", label: "Kích cỡ" }] } satisfies Options);
        }
        return undefined;
      },
    ]);

    const groupInputs = await screen.findAllByRole("combobox", { name: "Hiện khi chọn nhóm" });
    await user.click(groupInputs[2]!);
    await screen.findByRole("option", { name: "Kích cỡ" });
    await expectNoAxeViolations(document.body, "Repeater dependent Select open");
  }, 15_000);

  it("table with linked TextColumn and view page with download TextEntry pass axe", async () => {
    const ordersPage = fixture("page.shop-orders-link-column") as Page;
    const orderRows = fixture("rows.shop-orders-links") as Rows;
    const listView = renderPanel("/admin/orders", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(ordersPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/orders") return json(orderRows);
        return undefined;
      },
    ]);
    await screen.findByRole("link", { name: "10482" });
    await expectNoAxeViolations(listView.container, "Table with linked TextColumn");
    listView.unmount();

    const productViewPage = fixture("page.shop-product-view-download") as Page;
    const productDownload = fixture("infolist-record.shop-product-download") as InfolistRecord;
    const detailView = renderPanel("/admin/products/1", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(productViewPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_infolist/products/1") return json(productDownload);
        return undefined;
      },
    ]);
    await screen.findByRole("link", { name: "banh-kem-dau-20cm.jpg" });
    await expectNoAxeViolations(detailView.container, "ViewPage with download TextEntry");
  }, 15_000);
});

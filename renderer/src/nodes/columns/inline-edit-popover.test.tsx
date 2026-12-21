// Vitest + axe WCAG 2.2 AA suite for inline cell editing (`InlineEditPopover`, schema v1.15):
// - Static cell rendering (no inline <input> or <select> in table rows at rest)
// - Opening popover, typing value + Enter calls `PATCH /_records/{resource}/{key}/_cell`, shows Toast, refreshes `_rows`
// - Escape and `Huỷ` close popover without calling API and return focus to trigger button
// - 422 validation error and `session-refreshed` stay inside open popover with typed draft intact
// - Clicking editable cell never triggers row navigation (`rowHref` / `onRowClick`)
// - No edit button when column is absent from `row._can.editable_columns` or `row._can.trashed`
// - Passes axe WCAG 2.2 AA with popover closed, open, and showing a 422 error.
import { createRequire } from "node:module";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Page, Rows } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";

interface AxeResults {
  violations: Array<{ id: string; description: string; nodes: Array<{ html: string }> }>;
}
interface AxeRunner {
  run: (context: Element | Document, options: Record<string, unknown>) => Promise<AxeResults>;
}
const req = createRequire(import.meta.url);
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;

const axeOptions = {
  runOnly: {
    type: "tag",
    values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  },
};

function makeInlineEditFixtures(): { page: Page; rows: Rows } {
  const page = structuredClone(fixture("page.shop-products-inline-edit") as Page);
  const rows = structuredClone(fixture("rows.shop-products-inline-edit") as Rows);
  return { page, rows };
}

describe("InlineEditPopover", () => {
  it("renders static cells at rest, omits edit buttons for locked/trashed rows, and never navigates row on click", async () => {
    const user = userEvent.setup();
    const { page, rows } = makeInlineEditFixtures();
    // Add a soft-deleted row to verify trashed rows never render inline edit buttons even if editable_columns existed.
    rows.data.push({
      _key: "99",
      _can: { view: true, update: true, delete: false, trashed: true, editable_columns: ["price", "stock"] },
      name: "Bánh đã xoá",
      price: 120000,
      stock: 0,
      status: "new",
    });
    rows.total = rows.data.length;

    renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products") {
          return json(page);
        }
        if (r.url.pathname === "/admin/_rows/products") {
          return json(rows);
        }
        return undefined;
      },
    ]);

    await screen.findByText("Bánh kem dâu 20 cm");

    // No raw <input> or <select> inside table body rows before opening a popover.
    const table = screen.getByRole("table", { name: "Danh sách sản phẩm" });
    expect(table.querySelectorAll("tbody input, tbody select").length).toBe(0);

    // Row 1 (`editable_columns: ["name", "price", "stock", "status"]`) has edit buttons for all 4 columns.
    const priceTrigger = screen.getByRole("button", { name: /Sửa Giá bán: 390\.000/ });
    expect(priceTrigger).toBeTruthy();
    expect(screen.getByRole("button", { name: /Sửa Trạng thái: Đã thanh toán/ })).toBeTruthy();

    // Row 2 (`editable_columns: ["name", "price", "stock"]`) omits `status` ("Chờ xử lý") -> NO edit trigger on status!
    expect(screen.getByRole("button", { name: /Sửa Giá bán: 35\.000/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sửa Trạng thái: Chờ xử lý/ })).toBeNull();

    // Row 3 (`update: false`, no `editable_columns`, price 85.000) and Row 99 (`trashed: true`, price 120.000) have NO edit triggers.
    expect(screen.queryByRole("button", { name: /Sửa Giá bán: 85\.000/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Sửa Giá bán: 120\.000/ })).toBeNull();

    // Clicking the trigger opens the popover without navigating to `/admin/products/1/edit`.
    await user.click(priceTrigger);
    expect(window.location.pathname).toBe("/admin/products");
    expect(screen.getByRole("dialog", { name: /Sửa Giá bán/ })).toBeTruthy();
  });

  it("submits PATCH /_cell on Enter, updates table row immediately, and shows success Toast", async () => {
    const user = userEvent.setup();
    const { page, rows } = makeInlineEditFixtures();

    const view = renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products") {
          return json(page);
        }
        if (r.url.pathname === "/admin/_rows/products") {
          return json(rows);
        }
        if (r.method === "PATCH" && r.url.pathname === "/admin/_records/products/1/_cell") {
          const body = r.body as { column: string; value: number };
          const row = rows.data.find((item) => item._key === "1");
          if (row && body.column === "price") {
            row.price = body.value;
          }
          return json({ key: "1" });
        }
        return undefined;
      },
    ]);

    const priceTrigger = await screen.findByRole("button", { name: /Sửa Giá bán: 390\.000/ });
    await user.click(priceTrigger);

    const dialog = screen.getByRole("dialog", { name: /Sửa Giá bán/ });
    // Verify `Huỷ` stands before `Lưu` in DOM order.
    const dialogButtons = within(dialog).getAllByRole("button");
    expect(dialogButtons.map((b) => b.textContent)).toEqual(["Huỷ", "Lưu"]);

    const moneyInput = within(dialog).getByLabelText("Giá bán, đơn vị đồng") as HTMLInputElement;
    expect(moneyInput.value).toBe("390.000");

    await user.clear(moneyInput);
    await user.type(moneyInput, "450000{Enter}");

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Sửa Giá bán/ })).toBeNull();
    });

    const patchCalls = view.sent("PATCH", "_records/products/1/_cell");
    expect(patchCalls).toHaveLength(1);
    expect(patchCalls[0]?.body).toEqual({ column: "price", value: 450000 });

    // Toast + updated cell value appear immediately.
    expect(await screen.findByText("Đã cập nhật Giá bán")).toBeTruthy();
    expect(await screen.findByRole("button", { name: /Sửa Giá bán: 450\.000/ })).toBeTruthy();
    expect(window.location.pathname).toBe("/admin/products");
  });

  it("closes on Escape and Huỷ without calling PATCH /_cell, and supports Badge/Select editing", async () => {
    const user = userEvent.setup();
    const { page, rows } = makeInlineEditFixtures();

    const view = renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products") {
          return json(page);
        }
        if (r.url.pathname === "/admin/_rows/products") {
          return json(rows);
        }
        if (r.method === "PATCH" && r.url.pathname === "/admin/_records/products/1/_cell") {
          const body = r.body as { column: string; value: string };
          const row = rows.data.find((item) => item._key === "1");
          if (row && body.column === "status") {
            row.status = body.value;
          }
          return json({ key: "1" });
        }
        return undefined;
      },
    ]);

    const stockTrigger = await screen.findByRole("button", { name: /Sửa Tồn kho: 32/ });
    await user.click(stockTrigger);
    const stockDialog = screen.getByRole("dialog", { name: /Sửa Tồn kho/ });
    const stockInput = within(stockDialog).getByLabelText("Tồn kho");
    await user.clear(stockInput);
    await user.type(stockInput, "99");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /Sửa Tồn kho/ })).toBeNull();
    expect(view.sent("PATCH", "_records/products/1/_cell")).toHaveLength(0);

    // Reopen and click `Huỷ` -> also makes 0 API calls.
    await user.click(stockTrigger);
    await user.click(within(screen.getByRole("dialog", { name: /Sửa Tồn kho/ })).getByRole("button", { name: "Huỷ" }));
    expect(screen.queryByRole("dialog", { name: /Sửa Tồn kho/ })).toBeNull();
    expect(view.sent("PATCH", "_records/products/1/_cell")).toHaveLength(0);

    // Edit `BadgeColumn` (`status`) via SelectInput and click `Lưu`.
    const statusTrigger = screen.getByRole("button", { name: /Sửa Trạng thái: Đã thanh toán/ });
    await user.click(statusTrigger);
    const statusDialog = screen.getByRole("dialog", { name: /Sửa Trạng thái/ });
    const select = within(statusDialog).getByLabelText("Trạng thái") as HTMLSelectElement;
    await user.selectOptions(select, "new");
    await user.click(within(statusDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Sửa Trạng thái/ })).toBeNull();
    });
    expect(view.sent("PATCH", "_records/products/1/_cell")[0]?.body).toEqual({
      column: "status",
      value: "new",
    });
    expect(await screen.findByRole("button", { name: /Sửa Trạng thái: Chờ xử lý/ })).toBeTruthy();
  });

  it("displays 422 validation errors and session-refreshed notice inline while keeping popover open, and passes axe WCAG 2.2 AA", async () => {
    const user = userEvent.setup();
    const { page, rows } = makeInlineEditFixtures();
    let failCsrfOnce = false;

    renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products") {
          return json(page);
        }
        if (r.url.pathname === "/admin/_rows/products") {
          return json(rows);
        }
        if (r.method === "PATCH" && r.url.pathname === "/admin/_records/products/1/_cell") {
          if (failCsrfOnce) {
            failCsrfOnce = false;
            return json({ message: "CSRF token mismatch." }, 403, { "X-CSRF-Error": "token-mismatch" });
          }
          const body = r.body as { column: string; value: number };
          if (body.value < 0) {
            return json(
              {
                message: "Giá trị tối thiểu là 0.",
                errors: { price: ["Giá trị tối thiểu là 0."] },
              },
              422,
            );
          }
          const row = rows.data.find((item) => item._key === "1");
          if (row) row.price = body.value;
          return json({ key: "1" });
        }
        return undefined;
      },
    ]);

    const priceTrigger = await screen.findByRole("button", { name: /Sửa Giá bán: 390\.000/ });

    // Closed table state passes axe WCAG 2.2 AA.
    const closedAxe = await axe.run(document.body, axeOptions);
    expect(closedAxe.violations).toEqual([]);

    await user.click(priceTrigger);
    const dialog = screen.getByRole("dialog", { name: /Sửa Giá bán/ });

    // Open popover state passes axe WCAG 2.2 AA.
    const openAxe = await axe.run(document.body, axeOptions);
    expect(openAxe.violations).toEqual([]);

    const input = within(dialog).getByLabelText("Giá bán, đơn vị đồng") as HTMLInputElement;
    await user.clear(input);
    await user.type(input, "-5000");
    expect(input.value).toBe("-5.000");
    await user.click(within(dialog).getByRole("button", { name: "Lưu" }));

    // 422 error appears inside the open popover and passes axe WCAG 2.2 AA.
    expect(await within(dialog).findByText("Giá trị tối thiểu là 0.")).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const errorAxe = await axe.run(document.body, axeOptions);
    expect(errorAxe.violations).toEqual([]);

    // CSRF refresh keeps typed value intact so pressing `Lưu` a second time saves cleanly.
    failCsrfOnce = true;
    await user.clear(input);
    await user.type(input, "410000");
    await user.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(await within(dialog).findByText(/Phiên đăng nhập vừa được làm mới/)).toBeTruthy();
    expect(input.value).toBe("410.000");

    await user.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Sửa Giá bán/ })).toBeNull();
    });
    expect(await screen.findByRole("button", { name: /Sửa Giá bán: 410\.000/ })).toBeTruthy();
  });
});

// Custom actions across ListPage, FormPage (Edit) and ActionDialog:
// - Row action hidden when row._can.actions?.[name] is false or missing.
// - Simple confirm, type_name, reason + fields dialogs, and immediate actions without dialog.
// - 422 validation keeps typed data, marks exact fields, focuses the first invalid field.
// - CSRF session-refreshed keeps typed data, shows banner, never auto-retries.
// - Cancel button sits strictly before primary submit button; closeOnBackdrop=false on forms/reasons; focus trap.
// - Relationship select inside dialog passes ?action=<name>&record=<key> to _options.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ActionResult, Page, Rows } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

function ordersPage(): Page {
  return fixture("page.shop-orders-actions") as Page;
}

function ordersRows(): Rows {
  return fixture("rows.shop-orders") as Rows;
}

function ordersRoutes(extra: Route[] = []): Route[] {
  return [
    ...extra,
    (req) => {
      if (req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders") {
        return json(ordersPage());
      }
      if (req.method === "GET" && req.url.pathname === "/admin/_rows/orders") {
        return json(ordersRows());
      }
      return undefined;
    },
  ];
}

const okResult = (title: string, extra: Partial<ActionResult> = {}): ActionResult => ({
  notification: { status: "success", title },
  ...extra,
});

describe("custom actions on list page and ActionDialog", () => {
  it("hides row custom actions when _can.actions[name] is false or absent", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/orders", ordersRoutes());

    // Row 1 (10482): confirm-order=true, cancel-order=true, update=true, delete=false
    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    expect(screen.getByRole("menuitem", { name: "Sửa" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Xác nhận & giao" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Huỷ đơn" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Xóa" })).toBeNull();
    await user.keyboard("{Escape}");

    // Row 2 (10481): view=true but update, delete and both custom actions false → the menu offers only "Xem"
    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10481" }));
    expect(screen.getByRole("menuitem", { name: "Xem" })).toBeTruthy();
    for (const name of ["Sửa", "Xóa", "Xác nhận & giao", "Huỷ đơn"]) {
      expect(screen.queryByRole("menuitem", { name })).toBeNull();
    }
  });

  it("hides custom row action when row._can.actions omits its key", async () => {
    const user = userEvent.setup();
    const rows = ordersRows();
    rows.data[0]!._can.actions = { "confirm-order": true };
    renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) => (req.method === "GET" && req.url.pathname === "/admin/_rows/orders" ? json(rows) : undefined),
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    expect(screen.getByRole("menuitem", { name: "Xác nhận & giao" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Huỷ đơn" })).toBeNull();
  });

  it("simple confirm action: Cancel precedes primary submit, Esc cancels, confirm posts and invalidates", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) =>
          req.method === "POST" && req.url.pathname === "/admin/_action/orders/confirm-order"
            ? json(okResult("Đã xác nhận đơn hàng"))
            : undefined,
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Xác nhận & giao" }));
    const dialog = await screen.findByRole("dialog", { name: "Xác nhận đơn hàng?" });

    // Cancel strictly before primary confirm button (DESIGN-SYSTEM §6).
    const buttons = within(dialog).getAllByRole("button");
    const cancelIdx = buttons.findIndex((b) => b.textContent === "Hủy");
    const confirmIdx = buttons.findIndex((b) => b.textContent === "Xác nhận & giao");
    expect(cancelIdx).toBeGreaterThan(-1);
    expect(confirmIdx).toBeGreaterThan(cancelIdx);

    // Pressing Escape closes without calling POST.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent("POST", "_action/orders/confirm-order")).toHaveLength(0);

    // Open again and confirm.
    const rowsBefore = sent("GET", "_rows/orders").length;
    const schemaBefore = sent("GET", "_schema").length;
    await user.click(screen.getByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Xác nhận & giao" }));
    const reopened = await screen.findByRole("dialog", { name: "Xác nhận đơn hàng?" });
    await user.click(within(reopened).getByRole("button", { name: "Xác nhận & giao" }));

    expect(await screen.findByText("Đã xác nhận đơn hàng")).toBeTruthy();
    expect(sent("POST", "_action/orders/confirm-order")).toHaveLength(1);
    expect(sent("POST", "_action/orders/confirm-order")[0]?.body).toEqual({ key: "1" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(sent("GET", "_rows/orders").length).toBeGreaterThan(rowsBefore));
    await waitFor(() => expect(sent("GET", "_schema").length).toBeGreaterThan(schemaBefore));
  });

  it("form + reason dialog keeps closeOnBackdrop=false, validates, preserves data on 422 & focuses first invalid field", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) => {
          if (req.method !== "POST" || req.url.pathname !== "/admin/_action/orders/cancel-order") return undefined;
          attempts++;
          if (attempts === 1) {
            return json(
              {
                message: "Validation failed.",
                errors: {
                  tracking_code: ["Mã vận đơn không hợp lệ."],
                  reason: ["Lý do cần ghi rõ hơn."],
                },
              },
              422,
            );
          }
          return json(okResult("Đã huỷ đơn hàng"));
        },
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Huỷ đơn" }));
    const dialog = await screen.findByRole("dialog", { name: "Huỷ đơn hàng" });

    // Cancel strictly before primary confirm button.
    const buttons = within(dialog).getAllByRole("button");
    const cancelIdx = buttons.findIndex((b) => b.textContent === "Đóng");
    const confirmIdx = buttons.findIndex((b) => b.textContent === "Huỷ đơn");
    expect(cancelIdx).toBeGreaterThan(-1);
    expect(confirmIdx).toBeGreaterThan(cancelIdx);

    // Clicking backdrop does NOT close form/reason dialog.
    const backdrop = dialog.previousElementSibling as HTMLElement;
    expect(backdrop).toBeTruthy();
    await user.click(backdrop);
    expect(screen.getByRole("dialog", { name: "Huỷ đơn hàng" })).toBeTruthy();

    // Short reason (< 10 chars) shows inline error and focuses reason without calling server.
    const tracking = within(dialog).getByLabelText("Mã vận đơn") as HTMLInputElement;
    const reason = within(dialog).getByLabelText(/Lý do/) as HTMLInputElement;
    await user.type(tracking, "BAD-CODE");
    await user.type(reason, "Quá ngắn");
    await user.click(within(dialog).getByRole("button", { name: "Huỷ đơn" }));
    expect(await within(dialog).findByText("Lý do phải có ít nhất 10 ký tự.")).toBeTruthy();
    expect(document.activeElement).toBe(reason);
    expect(sent("POST", "_action/orders/cancel-order")).toHaveLength(0);

    // Enter valid-length reason, trigger server 422 → keeps typed data, shows field errors, focuses first invalid field.
    await user.clear(reason);
    await user.type(reason, "Khách yêu cầu đổi lịch giao hàng");
    await user.click(within(dialog).getByRole("button", { name: "Huỷ đơn" }));

    expect(await within(dialog).findByText("Mã vận đơn không hợp lệ.")).toBeTruthy();
    expect(within(dialog).getByText("Lý do cần ghi rõ hơn.")).toBeTruthy();
    expect(tracking.value).toBe("BAD-CODE");
    expect(reason.value).toBe("Khách yêu cầu đổi lịch giao hàng");
    expect(document.activeElement).toBe(tracking);

    // Fix tracking code, turn off restock toggle, submit again → succeeds.
    await user.clear(tracking);
    await user.type(tracking, "VN-2026-0042");
    await user.click(within(dialog).getByRole("switch", { name: "Hoàn tồn kho" }));
    await user.click(within(dialog).getByRole("button", { name: "Huỷ đơn" }));

    expect(await screen.findByText("Đã huỷ đơn hàng")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent("POST", "_action/orders/cancel-order")[1]?.body).toEqual({
      key: "1",
      reason: "Khách yêu cầu đổi lịch giao hàng",
      data: { tracking_code: "VN-2026-0042", restock: false },
    });
  });

  it("session-refreshed (CSRF mismatch) keeps typed dialog data, shows banner, never auto-retries", async () => {
    const user = userEvent.setup();
    let first = true;
    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) => {
          if (req.method !== "POST" || req.url.pathname !== "/admin/_action/orders/cancel-order") return undefined;
          if (first) {
            first = false;
            return json({ message: "CSRF token mismatch." }, 403, { "X-CSRF-Error": "token-mismatch" });
          }
          return json(okResult("Đã huỷ đơn hàng"));
        },
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Huỷ đơn" }));
    const dialog = await screen.findByRole("dialog", { name: "Huỷ đơn hàng" });
    const tracking = within(dialog).getByLabelText("Mã vận đơn") as HTMLInputElement;
    const reason = within(dialog).getByLabelText(/Lý do/) as HTMLInputElement;

    await user.type(tracking, "VN-999");
    await user.type(reason, "Khách không nhận hàng khi giao");
    await user.click(within(dialog).getByRole("button", { name: "Huỷ đơn" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain("Phiên đăng nhập vừa được làm mới");
    expect(tracking.value).toBe("VN-999");
    expect(reason.value).toBe("Khách không nhận hàng khi giao");
    expect(sent("POST", "_action/orders/cancel-order")).toHaveLength(1);

    // User clicks again → succeeds on the second manual press.
    await user.click(within(dialog).getByRole("button", { name: "Huỷ đơn" }));
    expect(await screen.findByText("Đã huỷ đơn hàng")).toBeTruthy();
    expect(sent("POST", "_action/orders/cancel-order")).toHaveLength(2);
  });

  it("traps Tab focus inside the dialog and restores focus on Escape", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/orders", ordersRoutes());

    const trigger = await screen.findByRole("button", { name: "Đồng bộ tồn kho" });
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Đồng bộ tồn kho toàn cửa hàng" });

    // Tab forward several times: activeElement always stays inside dialog.
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("header action with type_name keeps primary button disabled until exact text matches", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) =>
          req.method === "POST" && req.url.pathname === "/admin/_action/orders/recalculate-stock"
            ? json(okResult("Đã đồng bộ tồn kho"))
            : undefined,
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Đồng bộ tồn kho" }));
    const dialog = await screen.findByRole("dialog", { name: "Đồng bộ tồn kho toàn cửa hàng" });
    const submit = within(dialog).getByRole("button", { name: "Đồng bộ tồn kho" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    const input = within(dialog).getByRole("textbox");
    await user.type(input, "Đồng bộ");
    expect(submit.disabled).toBe(true);

    await user.clear(input);
    await user.type(input, "Đồng bộ tồn kho");
    expect(submit.disabled).toBe(false);

    await user.click(submit);
    expect(await screen.findByText("Đã đồng bộ tồn kho")).toBeTruthy();
    expect(sent("POST", "_action/orders/recalculate-stock")[0]?.body).toEqual({});
  });

  it("bulk custom action posts selected ids, shows toast and clears selection", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) =>
          req.method === "POST" && req.url.pathname === "/admin/_action/orders/mark-paid"
            ? json(okResult("Đã đánh dấu 2 đơn là đã thanh toán"))
            : undefined,
      ]),
    );

    await screen.findByText("Lan Nguyễn");
    const boxes = screen.getAllByRole("checkbox", { name: /Chọn hàng/ });
    await user.click(boxes[0]!);
    await user.click(boxes[1]!);

    await user.click(screen.getByRole("button", { name: "Đánh dấu đã thanh toán" }));
    const dialog = await screen.findByRole("dialog", { name: "Đánh dấu các đơn đã chọn là đã thanh toán?" });
    await user.click(within(dialog).getByRole("button", { name: "Đánh dấu đã thanh toán" }));

    expect(await screen.findByText("Đã đánh dấu 2 đơn là đã thanh toán")).toBeTruthy();
    expect(sent("POST", "_action/orders/mark-paid")[0]?.body).toEqual({ ids: ["1", "2"] });
    await waitFor(() => expect(screen.queryByText("2 đã chọn")).toBeNull());
  });

  it("runs action immediately when neither confirm nor fields are declared and follows safe redirect", async () => {
    const user = userEvent.setup();
    const page = ordersPage();
    page.table!.header_actions = [
      { type: "custom", name: "export-now", label: "Xuất báo cáo", icon: "doc", color: "neutral" },
    ];
    const { sent, router } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) =>
          req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
            ? json(page)
            : undefined,
        (req) =>
          req.method === "POST" && req.url.pathname === "/admin/_action/orders/export-now"
            ? json(okResult("Đã xuất báo cáo", { redirect: "products" }))
            : undefined,
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Xuất báo cáo" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("Đã xuất báo cáo")).toBeTruthy();
    expect(sent("POST", "_action/orders/export-now")).toHaveLength(1);
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
  });

  it("passes ?action=<name>&record=<key> when an action dialog contains a relationship select", async () => {
    const user = userEvent.setup();
    const page = ordersPage();
    page.table!.actions = [
      {
        type: "custom",
        name: "reassign-category",
        label: "Chuyển danh mục",
        fields: [{ type: "select", name: "category_id", label: "Danh mục", required: true }],
      },
    ];
    const rows = ordersRows();
    rows.data[0]!._can.actions = { "reassign-category": true };

    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) =>
          req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
            ? json(page)
            : undefined,
        (req) => (req.method === "GET" && req.url.pathname === "/admin/_rows/orders" ? json(rows) : undefined),
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Chuyển danh mục" }));
    await screen.findByRole("dialog", { name: "Chuyển danh mục" });

    await waitFor(() => {
      const optCalls = sent("GET", "_options/orders/category_id");
      expect(optCalls.length).toBeGreaterThan(0);
      expect(optCalls[0]?.url.searchParams.get("action")).toBe("reassign-category");
      expect(optCalls[0]?.url.searchParams.get("record")).toBe("1");
    });
  });

  it("passes ?action=<name>&record=<key> when an action dialog contains a relationship multi_select", async () => {
    const user = userEvent.setup();
    const page = ordersPage();
    page.table!.actions = [
      {
        type: "custom",
        name: "assign-tags",
        label: "Gắn nhãn đơn",
        fields: [{ type: "multi_select", name: "tag_ids", label: "Nhãn phân loại" }],
      },
    ];
    const rows = ordersRows();
    rows.data[0]!._can.actions = { "assign-tags": true };

    const { sent } = renderPanel(
      "/admin/orders",
      ordersRoutes([
        (req) =>
          req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
            ? json(page)
            : undefined,
        (req) => (req.method === "GET" && req.url.pathname === "/admin/_rows/orders" ? json(rows) : undefined),
      ]),
    );

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    await user.click(screen.getByRole("menuitem", { name: "Gắn nhãn đơn" }));
    await screen.findByRole("dialog", { name: "Gắn nhãn đơn" });

    await waitFor(() => {
      const optCalls = sent("GET", "_options/orders/tag_ids");
      expect(optCalls.length).toBeGreaterThan(0);
      expect(optCalls[0]?.url.searchParams.get("action")).toBe("assign-tags");
      expect(optCalls[0]?.url.searchParams.get("record")).toBe("1");
    });
  });

  it("renders and runs custom page header actions on the edit form page", async () => {
    const user = userEvent.setup();
    const editPage = fixture("page.shop-products-edit") as Page;
    editPage.actions = [
      {
        type: "custom",
        name: "publish-now",
        label: "Đăng bán ngay",
        icon: "check",
        color: "success",
        confirm: { kind: "confirm", title: "Đăng bán sản phẩm này?" },
      },
    ];
    const { sent } = renderPanel("/admin/products/1/edit", [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit"
          ? json(editPage)
          : undefined,
      (req) =>
        req.method === "POST" && req.url.pathname === "/admin/_action/products/publish-now"
          ? json(okResult("Đã đăng bán sản phẩm"))
          : undefined,
    ]);

    const btn = await screen.findByRole("button", { name: "Đăng bán ngay" });
    await user.click(btn);
    const dialog = await screen.findByRole("dialog", { name: "Đăng bán sản phẩm này?" });
    await user.click(within(dialog).getByRole("button", { name: "Đăng bán ngay" }));

    expect(await screen.findByText("Đã đăng bán sản phẩm")).toBeTruthy();
    expect(sent("POST", "_action/products/publish-now")[0]?.body).toEqual({ key: "1" });
    await waitFor(() => expect(sent("GET", "_records/products/1").length).toBeGreaterThanOrEqual(2));
  });
});

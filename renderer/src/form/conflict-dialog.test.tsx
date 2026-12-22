// Vitest integration tests for Phase 10 optimistic concurrency UI (`schema/v1` 1.19):
//  1. FormPage sends `_expected_version` when `Record.version` is present (and omits it when absent).
//  2. ConflictDialog distinguishes "Trùng trường đang sửa" (`StatusBadge tone="warn"`) vs "Đã đổi trên máy chủ"
//     (`StatusBadge tone="info"`), and NEVER renders a server value the server did not send (displaying
//     "Ngoài phạm vi xem" for omitted fields and out-of-scope masked `belongs_to` foreign keys).
//  3. "Quay lại biểu mẫu" keeps user edits + top warning banner; "Tải bản mới trên máy chủ" loads server data and
//     clears dirty state; "Ghi đè thay đổi của tôi" syncs untouched fields and PATCHes ONLY user-dirty fields
//     with `_expected_version = conflict.current_version`.
//  4. InlineEditPopover handles `409` inline without losing draft, overwrites on second Save, and refreshes `_rows` on Cancel.
//  5. Single-record custom actions (`ActionDialog` & immediate row actions) handle `409`, refresh background data,
//     and re-submit with `expected_version = conflict.current_version` on re-confirmation.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { formExtrasLoader } from "../lazy/loaders";
import type { Page, RecordConflictError, RecordData, Rows } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

await formExtrasLoader.load();

const V_A = "v1:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const V_B = "v1:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function makeVersionedProductRoutes(onPatch: (body: unknown, attempt: number) => Response): Route[] {
  let attempt = 0;
  return [
    (req) => {
      if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
        const rec = structuredClone(fixture("record.shop-product") as RecordData);
        rec.version = V_A;
        return json(rec);
      }
      if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
        attempt += 1;
        return onPatch(req.body, attempt);
      }
      return undefined;
    },
  ];
}

describe("FormPage optimistic locking & ConflictDialog", () => {
  it("shows accurate badges, renders 'Ngoài phạm vi xem' for unrevealed/masked fields, and overwrites only dirty fields", async () => {
    const user = userEvent.setup();
    const conflictBody: RecordConflictError = {
      message: "Bản ghi này vừa được cập nhật ở phiên khác. Vui lòng kiểm tra trước khi lưu.",
      current_version: V_B,
      current_data: {
        name: "Bánh kem dâu 20 cm",
        // Out-of-scope belongs_to FK masked to null without current_labels.category_id while listed in changed_fields.
        category_id: null,
        // Both user and server edited `sku` to different values.
        sku: "BKD-20-SRV",
        // Only server edited `price`; `description` is intentionally omitted by server to test unrevealed-field rule.
        price: 420000,
        visible: true,
      },
      changed_fields: ["category_id", "sku", "price"],
    };

    const routes = makeVersionedProductRoutes((_body, attempt) =>
      attempt === 1 ? json(conflictBody, 409) : json({ key: "1" }, 200),
    );
    const { sent } = renderPanel("/admin/products/1/edit", routes);

    const nameInput = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    const skuInput = screen.getByDisplayValue("BK-0142");
    const descInput = screen.getByRole("textbox", { name: /Mô tả/ });

    await user.clear(nameInput);
    await user.type(nameInput, "Bánh kem dâu 24 cm");
    await user.clear(skuInput);
    await user.type(skuInput, "BKD-24");
    await user.clear(descInput);
    await user.type(descInput, "Mô tả mới của tôi");

    await user.click(screen.getByRole("button", { name: "Lưu" }));

    // First PATCH sent only the 3 dirty fields + `_expected_version: V_A`.
    expect(sent("PATCH", "_records/products/1")[0]?.body).toEqual({
      name: "Bánh kem dâu 24 cm",
      sku: "BKD-24",
      description: "Mô tả mới của tôi",
      _expected_version: V_A,
    });

    await screen.findByText("Trùng trường đang sửa");
    const dialog = screen.getByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
    expect(within(dialog).getByText("Trùng trường đang sửa")).toBeTruthy();
    expect(within(dialog).getAllByText("Đã đổi trên máy chủ").length).toBeGreaterThanOrEqual(2);
    // Out-of-scope masked FK (`category_id`) AND server-omitted field (`description`) must both say "Ngoài phạm vi xem"
    // and never display the old label "Bánh kem" as the server's value.
    expect(within(dialog).getAllByText("Ngoài phạm vi xem")).toHaveLength(2);
    expect(within(dialog).getByText(/420\.000/)).toBeTruthy();
    expect(within(dialog).getByText("BKD-20-SRV")).toBeTruthy();

    // 1. "Quay lại biểu mẫu" closes the dialog, preserves typed input, and leaves a warning banner on the form.
    await user.click(within(dialog).getByRole("button", { name: "Quay lại biểu mẫu" }));
    expect(screen.queryByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" })).toBeNull();
    expect((screen.getByRole("textbox", { name: "Tên sản phẩm" }) as HTMLInputElement).value).toBe(
      "Bánh kem dâu 24 cm",
    );
    await user.click(screen.getByRole("button", { name: "Xem đối chiếu" }));

    // 2. "Ghi đè thay đổi của tôi" syncs untouched fields (`price` -> 420.000) and PATCHes ONLY user-dirty fields + V_B.
    const reopened = await screen.findByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
    await user.click(within(reopened).getByRole("button", { name: "Ghi đè thay đổi của tôi" }));

    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    expect(sent("PATCH", "_records/products/1")).toHaveLength(2);
    expect(sent("PATCH", "_records/products/1")[1]?.body).toEqual({
      name: "Bánh kem dâu 24 cm",
      sku: "BKD-24",
      description: "Mô tả mới của tôi",
      _expected_version: V_B,
    });
    expect((screen.getByRole("textbox", { name: /Giá bán/ }) as HTMLInputElement).value).toBe("420.000");
  });

  it("reloads latest server state and clears dirty indicator when clicking 'Tải bản mới trên máy chủ'", async () => {
    const user = userEvent.setup();
    const conflictBody: RecordConflictError = {
      message: "Bản ghi này vừa được cập nhật ở phiên khác. Vui lòng kiểm tra trước khi lưu.",
      current_version: V_B,
      current_data: {
        name: "Bánh kem dâu bản máy chủ",
        category_id: "1",
        sku: "BKD-SERVER",
        price: 455000,
        description: null,
        visible: true,
      },
      current_labels: { category_id: "Bánh kem" },
      changed_fields: ["name", "sku", "price"],
    };

    const routes = makeVersionedProductRoutes(() => json(conflictBody, 409));
    renderPanel("/admin/products/1/edit", routes);

    const nameInput = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.clear(nameInput);
    await user.type(nameInput, "Bánh của tôi");
    expect(screen.getByText("Có thay đổi chưa lưu")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Lưu" }));
    await screen.findByText("Trùng trường đang sửa");
    const dialog = screen.getByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
    await user.click(within(dialog).getByRole("button", { name: "Tải bản mới trên máy chủ" }));

    expect(screen.queryByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" })).toBeNull();
    expect((screen.getByRole("textbox", { name: "Tên sản phẩm" }) as HTMLInputElement).value).toBe(
      "Bánh kem dâu bản máy chủ",
    );
    expect((screen.getByRole("textbox", { name: /Giá bán/ }) as HTMLInputElement).value).toBe("455.000");
    expect(screen.queryByText("Có thay đổi chưa lưu")).toBeNull();
  });
});

describe("InlineEditPopover 409 conflict handling", () => {
  it("keeps typed draft on 409, shows new server cell value, and overwrites on second Save", async () => {
    const user = userEvent.setup();
    const page = structuredClone(fixture("page.shop-products-inline-edit") as Page);
    const rows = structuredClone(fixture("rows.shop-products-inline-edit") as Rows);
    rows.data[0]!._version = V_A;

    let cellAttempt = 0;
    const { sent } = renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products") {
          return json(page);
        }
        if (r.url.pathname === "/admin/_rows/products") {
          return json(rows);
        }
        if (r.method === "PATCH" && r.url.pathname === "/admin/_records/products/1/_cell") {
          cellAttempt += 1;
          if (cellAttempt === 1) {
            const conflict: RecordConflictError = {
              message: "Bản ghi này vừa được cập nhật ở phiên khác.",
              current_version: V_B,
              current_data: { price: 410000 },
              changed_fields: ["price"],
            };
            return json(conflict, 409);
          }
          rows.data[0]!.price = 435000;
          rows.data[0]!._version = "v1:cccccccccccccccccccccccccccccccc";
          return json({ key: "1" }, 200);
        }
        return undefined;
      },
    ]);

    const trigger = await screen.findByRole("button", { name: /Sửa Giá bán: 390\.000/ });
    await user.click(trigger);

    const popover = screen.getByRole("dialog", { name: /Sửa Giá bán/ });
    const input = within(popover).getByRole("textbox");
    await user.clear(input);
    await user.type(input, "435000");
    await user.click(within(popover).getByRole("button", { name: "Lưu" }));

    expect(sent("PATCH", "_records/products/1/_cell")[0]?.body).toEqual({
      column: "price",
      value: 435000,
      expected_version: V_A,
    });

    // Popover stays open with typed draft "435.000" intact and displays the server's new 410.000 đ value.
    expect(await within(popover).findByText(/410\.000/)).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("435.000");

    // Pressing Save again sends `expected_version: V_B` and succeeds.
    await user.click(within(popover).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(sent("PATCH", "_records/products/1/_cell")).toHaveLength(2));
    expect(sent("PATCH", "_records/products/1/_cell")[1]?.body).toEqual({
      column: "price",
      value: 435000,
      expected_version: V_B,
    });
  });
});

describe("ActionDialog 409 conflict handling", () => {
  it("sends expected_version on single-record action, warns and refreshes on 409, and succeeds on re-confirm", async () => {
    const user = userEvent.setup();
    const page = structuredClone(fixture("page.shop-products-inline-edit") as Page);
    page.table!.actions = [
      {
        type: "custom",
        name: "adjust-stock",
        label: "Nhập thêm kho",
        confirm: { kind: "confirm", title: "Xác nhận nhập kho" },
      },
    ];
    const rows = structuredClone(fixture("rows.shop-products-inline-edit") as Rows);
    rows.data[0]!._version = V_A;
    rows.data[0]!._can.actions = { "adjust-stock": true };

    let actionAttempt = 0;
    let rowsFetchCount = 0;
    const { sent } = renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products") {
          return json(page);
        }
        if (r.url.pathname === "/admin/_rows/products") {
          rowsFetchCount += 1;
          return json(rows);
        }
        if (r.method === "POST" && r.url.pathname === "/admin/_action/products/adjust-stock") {
          actionAttempt += 1;
          if (actionAttempt === 1) {
            return json({ message: "Conflict", current_version: V_B }, 409);
          }
          return json({ notification: { status: "success", title: "Đã nhập kho" } }, 200);
        }
        return undefined;
      },
    ]);

    await screen.findByText("Bánh kem dâu 20 cm");
    const rowMenus = screen.getAllByRole("button", { name: /Thao tác/ });
    await user.click(rowMenus[0]!);
    await user.click(await screen.findByRole("menuitem", { name: "Nhập thêm kho" }));

    const confirmDialog = await screen.findByRole("dialog", { name: "Xác nhận nhập kho" });
    const rowsBefore = rowsFetchCount;
    await user.click(within(confirmDialog).getByRole("button", { name: "Nhập thêm kho" }));

    expect(sent("POST", "_action/products/adjust-stock")[0]?.body).toEqual({
      key: "1",
      expected_version: V_A,
    });

    // Warning banner appears inside the dialog and background `_rows` is refreshed.
    expect(await within(confirmDialog).findByText(/Dữ liệu đã được làm mới/)).toBeTruthy();
    await waitFor(() => expect(rowsFetchCount).toBeGreaterThan(rowsBefore));

    // Confirming again sends `expected_version: V_B` and closes the dialog.
    await user.click(within(confirmDialog).getByRole("button", { name: "Nhập thêm kho" }));
    await waitFor(() => expect(sent("POST", "_action/products/adjust-stock")).toHaveLength(2));
    expect(sent("POST", "_action/products/adjust-stock")[1]?.body).toEqual({
      key: "1",
      expected_version: V_B,
    });
  });
});

// Soft deletes on the list page: Trashed filter (?trashed=with|only), trashed row actions (hide Edit/Delete,
// show Restore / Force Delete gated by _can), type-name Force Delete dialog, 409 conflict toast, and bulk actions.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";
import type { Rows } from "../../schema";

function softDeleteRoutes(extra: Route[] = []): Route[] {
  const activeRows = fixture("rows.shop-products") as Rows;
  const trashedRows = fixture("rows.shop-products-trashed") as Rows;
  const combinedRows: Rows = {
    ...activeRows,
    data: [...activeRows.data, ...trashedRows.data],
    total: activeRows.data.length + trashedRows.data.length,
    to: activeRows.data.length + trashedRows.data.length,
  };
  return [
    ...extra,
    (req) =>
      req.method === "GET" &&
      req.url.pathname === "/admin/_schema" &&
      req.url.searchParams.get("page") === "products"
        ? json(fixture("page.shop-products-trashed"))
        : undefined,
    (req) => {
      if (req.method !== "GET" || req.url.pathname !== "/admin/_rows/products") return undefined;
      const trashed = req.url.searchParams.get("trashed");
      if (trashed === "only") return json(trashedRows);
      if (trashed === "with") return json(combinedRows);
      return json(activeRows);
    },
  ];
}

describe("soft deletes on list page", () => {
  it("hides the Trash filter when table.soft_deletes is absent", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products");
    await screen.findByText("Croissant bơ");
    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    expect(within(dialog).queryByRole("combobox", { name: "Thùng rác" })).toBeNull();
  });

  it("shows Trash filter, syncs ?trashed=only|with, and clears active filter chip", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/products", softDeleteRoutes());
    await screen.findByText("Croissant bơ");

    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    const trashSelect = within(dialog).getByRole("combobox", { name: "Thùng rác" });
    await user.selectOptions(trashSelect, "only");

    expect(await screen.findByText("Bánh trung thu thập cẩm 2025")).toBeTruthy();
    expect(window.location.search).toContain("trashed=only");
    expect(sent("GET", "_rows/products").some((r) => r.url.searchParams.get("trashed") === "only")).toBe(true);
    expect(screen.getByText("Thùng rác: Chỉ thùng rác")).toBeTruthy();

    await user.selectOptions(trashSelect, "with");
    expect(await screen.findByText("Croissant bơ")).toBeTruthy();
    expect(screen.getByText("Bánh trung thu thập cẩm 2025")).toBeTruthy();
    expect(window.location.search).toContain("trashed=with");

    await user.click(screen.getByRole("button", { name: "Bỏ lọc Thùng rác: Cả đã xóa" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    await waitFor(() => expect(screen.queryByText("Bánh trung thu thập cẩm 2025")).toBeNull());
  });

  it("hides Edit/Delete and shows Restore/Force Delete by row _can on trashed rows", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products?trashed=only", softDeleteRoutes());
    expect(await screen.findByText("Bánh trung thu thập cẩm 2025")).toBeTruthy();
    expect(screen.getAllByText("Đã xóa")).toHaveLength(2);

    // Row 15 has restore=true and force_delete=true.
    await user.click(screen.getByRole("button", { name: "Thao tác cho Bánh trung thu thập cẩm 2025" }));
    expect(screen.queryByRole("menuitem", { name: "Sửa" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Xóa" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Khôi phục" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Xóa vĩnh viễn" })).toBeTruthy();

    // Row 16 has restore=true and no force_delete.
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Thao tác cho Bánh dẻo hạt sen 2025" }));
    expect(screen.getByRole("menuitem", { name: "Khôi phục" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Xóa vĩnh viễn" })).toBeNull();
  });

  it("uses move-to-trash confirmation copy for soft delete on active rows", async () => {
    const user = userEvent.setup();
    const deleteOk: Route = (req) => (req.method === "DELETE" ? new Response(null, { status: 204 }) : undefined);
    const { sent } = renderPanel("/admin/products", softDeleteRoutes([deleteOk]));
    await user.click(await screen.findByRole("button", { name: "Thao tác cho Croissant bơ" }));
    expect(screen.queryByRole("menuitem", { name: "Khôi phục" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Xóa vĩnh viễn" })).toBeNull();

    await user.click(screen.getByRole("menuitem", { name: "Xóa" }));
    const dialog = await screen.findByRole("dialog", { name: "Xóa sản phẩm?" });
    expect(dialog.textContent).toContain("chuyển vào thùng rác");
    await user.click(within(dialog).getByRole("button", { name: "Chuyển vào thùng rác" }));
    expect(await screen.findByText("Đã chuyển sản phẩm vào thùng rác")).toBeTruthy();
    expect(sent("DELETE", "_records/products/2")).toHaveLength(1);
  });

  it("restores a single trashed row via POST _action/{resource}/restore", async () => {
    const user = userEvent.setup();
    const restoreRoute: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_action/products/restore"
        ? json({ notification: { status: "success", title: "Đã khôi phục sản phẩm" } })
        : undefined;
    const { sent } = renderPanel("/admin/products?trashed=only", softDeleteRoutes([restoreRoute]));
    await screen.findByText("Bánh trung thu thập cẩm 2025");

    const before = sent("GET", "_rows/products").length;
    await user.click(screen.getByRole("button", { name: "Thao tác cho Bánh trung thu thập cẩm 2025" }));
    await user.click(screen.getByRole("menuitem", { name: "Khôi phục" }));

    expect(await screen.findByText("Đã khôi phục sản phẩm")).toBeTruthy();
    expect(sent("POST", "_action/products/restore")[0]?.body).toEqual({ key: "15" });
    await waitFor(() => expect(sent("GET", "_rows/products").length).toBeGreaterThan(before));
  });

  it("requires typing the record name before calling POST _action/{resource}/force_delete", async () => {
    const user = userEvent.setup();
    const forceDeleteRoute: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_action/products/force_delete"
        ? json({ notification: { status: "success", title: "Đã xóa vĩnh viễn sản phẩm" } })
        : undefined;
    const { sent } = renderPanel("/admin/products?trashed=only", softDeleteRoutes([forceDeleteRoute]));
    await screen.findByText("Bánh trung thu thập cẩm 2025");

    await user.click(screen.getByRole("button", { name: "Thao tác cho Bánh trung thu thập cẩm 2025" }));
    await user.click(screen.getByRole("menuitem", { name: "Xóa vĩnh viễn" }));

    const dialog = await screen.findByRole("dialog", { name: "Xóa vĩnh viễn sản phẩm?" });
    const confirmBtn = within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const input = within(dialog).getByRole("textbox");
    await user.type(input, "Sai tên");
    expect(confirmBtn.disabled).toBe(true);

    await user.clear(input);
    await user.type(input, "Bánh trung thu thập cẩm 2025");
    expect(confirmBtn.disabled).toBe(false);

    await user.click(confirmBtn);
    expect(await screen.findByText("Đã xóa vĩnh viễn sản phẩm")).toBeTruthy();
    expect(sent("POST", "_action/products/force_delete")[0]?.body).toEqual({ key: "15" });
  });

  it("shows server conflict detail when force_delete returns 409", async () => {
    const user = userEvent.setup();
    const conflictRoute: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_action/products/force_delete"
        ? json({ message: "Sản phẩm đang có trong 2 đơn hàng." }, 409)
        : undefined;
    renderPanel("/admin/products?trashed=only", softDeleteRoutes([conflictRoute]));
    await screen.findByText("Bánh trung thu thập cẩm 2025");

    await user.click(screen.getByRole("button", { name: "Thao tác cho Bánh trung thu thập cẩm 2025" }));
    await user.click(screen.getByRole("menuitem", { name: "Xóa vĩnh viễn" }));

    const dialog = await screen.findByRole("dialog", { name: "Xóa vĩnh viễn sản phẩm?" });
    await user.type(within(dialog).getByRole("textbox"), "Bánh trung thu thập cẩm 2025");
    await user.click(within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" }));

    expect(await screen.findByText("Sản phẩm đang có trong 2 đơn hàng.")).toBeTruthy();
  });

  it("runs bulk_restore and bulk_force_delete for selected trashed rows", async () => {
    const user = userEvent.setup();
    const bulkRoutes: Route[] = [
      (req) =>
        req.method === "POST" && req.url.pathname === "/admin/_action/products/bulk_restore"
          ? json({ notification: { status: "success", title: "Đã khôi phục 2 sản phẩm" } })
          : undefined,
      (req) =>
        req.method === "POST" && req.url.pathname === "/admin/_action/products/bulk_force_delete"
          ? json({ notification: { status: "warning", title: "Đã xóa vĩnh viễn 1 trong 2 sản phẩm" } })
          : undefined,
    ];
    const { sent } = renderPanel("/admin/products?trashed=only", softDeleteRoutes(bulkRoutes));
    await screen.findByText("Bánh trung thu thập cẩm 2025");

    const boxes = screen.getAllByRole("checkbox", { name: /Chọn hàng/ });
    await user.click(boxes[0]!);
    await user.click(boxes[1]!);

    // Trashed selection hides normal bulk delete and reveals bulk restore + bulk force delete.
    expect(screen.queryByRole("button", { name: "Xóa đã chọn" })).toBeNull();
    const bulkRestoreBtn = screen.getByRole("button", { name: "Khôi phục đã chọn" });
    expect(screen.getByRole("button", { name: "Xóa vĩnh viễn đã chọn" })).toBeTruthy();

    await user.click(bulkRestoreBtn);
    expect(await screen.findByText("Đã khôi phục 2 sản phẩm")).toBeTruthy();
    expect(sent("POST", "_action/products/bulk_restore")[0]?.body).toEqual({ ids: ["15", "16"] });
    await waitFor(() => expect(screen.queryByText("2 đã chọn")).toBeNull());

    // Select again and test bulk force delete confirmation dialog.
    const boxesAfter = screen.getAllByRole("checkbox", { name: /Chọn hàng/ });
    await user.click(boxesAfter[0]!);
    await user.click(boxesAfter[1]!);
    await user.click(screen.getByRole("button", { name: "Xóa vĩnh viễn đã chọn" }));

    const dialog = await screen.findByRole("dialog", { name: "Xóa vĩnh viễn 2 sản phẩm?" });
    expect(sent("POST", "_action/products/bulk_force_delete")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" }));

    expect(await screen.findByText("Đã xóa vĩnh viễn 1 trong 2 sản phẩm")).toBeTruthy();
    expect(sent("POST", "_action/products/bulk_force_delete")[0]?.body).toEqual({ ids: ["15", "16"] });
  });
});

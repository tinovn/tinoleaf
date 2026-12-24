// Delete from the list: a row's menu, and bulk delete of the selected rows with the server's (partial) result.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

const deleteOk: Route = (req) => (req.method === "DELETE" ? new Response(null, { status: 204 }) : undefined);
const bulkPartial: Route = (req) =>
  req.method === "POST" && req.url.pathname === "/admin/_action/products/bulk_delete"
    ? json(fixture("action-result.bulk-delete"))
    : undefined;

describe("delete from the list", () => {
  it("a row the user may not delete has no delete item", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products");
    await user.click(await screen.findByRole("button", { name: "Thao tác cho Bánh kem dâu 20 cm" }));
    expect(screen.getByRole("menuitem", { name: "Sửa" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Xóa" })).toBeNull();
  });

  it("row menu → confirm → DELETE, notification, rows asked again", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/products", [deleteOk]);
    await user.click(await screen.findByRole("button", { name: "Thao tác cho Croissant bơ" }));
    await user.click(screen.getByRole("menuitem", { name: "Xóa" }));
    const dialog = await screen.findByRole("dialog", { name: "Xóa sản phẩm?" });
    expect(dialog.textContent).toContain("Croissant bơ");
    const before = sent("GET", "_rows/products").length;
    await user.click(within(dialog).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa sản phẩm")).toBeTruthy();
    expect(sent("DELETE", "_records/products/2")).toHaveLength(1);
    await waitFor(() => expect(sent("GET", "_rows/products").length).toBeGreaterThan(before));
  });

  it("cancelling calls nothing", async () => {
    const user = userEvent.setup();
    const { requests } = renderPanel("/admin/products", [deleteOk]);
    await user.click(await screen.findByRole("button", { name: "Thao tác cho Croissant bơ" }));
    await user.click(screen.getByRole("menuitem", { name: "Xóa" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(requests.filter((r) => r.method !== "GET")).toHaveLength(0);
  });

  it("bulk delete sends the selected keys and shows the server's partial result", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/products", [bulkPartial]);
    await screen.findByText("Croissant bơ");
    const boxes = screen.getAllByRole("checkbox", { name: /Chọn hàng/ });
    await user.click(boxes[0]!);
    await user.click(boxes[1]!);
    await user.click(screen.getByRole("button", { name: "Xóa đã chọn" }));
    const dialog = await screen.findByRole("dialog", { name: "Xóa 2 sản phẩm?" });
    await user.click(within(dialog).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa 8 trong 10 bản ghi")).toBeTruthy();
    expect(screen.getByText("2 bản ghi không có quyền xóa.")).toBeTruthy();
    expect(sent("POST", "_action/products/bulk_delete")[0]?.body).toEqual({ ids: ["1", "2"] });
    await waitFor(() => expect(screen.queryByText("2 đã chọn")).toBeNull());
  });
});

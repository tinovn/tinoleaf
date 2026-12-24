// TrashedBanner on ViewPage and FormPage: shown when `page.page.trashed === true`, includes a Restore button
// only when the server grants restore permission, and calls POST `_action/{resource}/restore`.
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import type { InfolistRecord, Page, RecordData } from "../schema";

describe("TrashedBanner on view and edit pages", () => {
  it("shows banner with Restore button on ViewPage when trashed and restorable", async () => {
    const user = userEvent.setup();
    let trashed = true;
    const basePage = fixture("page.shop-order-view") as Page;
    const baseRecord = fixture("infolist-record.shop-order") as InfolistRecord;

    const routes: Route[] = [
      (req) =>
        req.method === "GET" &&
        req.url.pathname === "/admin/_schema" &&
        req.url.searchParams.get("page") === "orders/1"
          ? json({
              ...basePage,
              page: { ...basePage.page, trashed, can: { create: false, update: false, delete: false } },
            })
          : undefined,
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_infolist/orders/1"
          ? json({
              ...baseRecord,
              can: { update: false, delete: false, restore: trashed, trashed },
            })
          : undefined,
      (req) => {
        if (req.method === "POST" && req.url.pathname === "/admin/_action/orders/restore") {
          trashed = false;
          return json({ notification: { status: "success", title: "Đã khôi phục đơn hàng" } });
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/orders/1", routes);
    expect(await screen.findByText("Bản ghi này đang nằm trong thùng rác.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Khôi phục" }));
    expect(await screen.findByText("Đã khôi phục đơn hàng")).toBeTruthy();
    expect(sent("POST", "_action/orders/restore")[0]?.body).toEqual({ key: "1" });
    await waitFor(() => expect(screen.queryByText("Bản ghi này đang nằm trong thùng rác.")).toBeNull());
  });

  it("shows banner without Restore button on ViewPage when restore permission is absent", async () => {
    const basePage = fixture("page.shop-order-view") as Page;
    const baseRecord = fixture("infolist-record.shop-order") as InfolistRecord;
    const routes: Route[] = [
      (req) =>
        req.method === "GET" &&
        req.url.pathname === "/admin/_schema" &&
        req.url.searchParams.get("page") === "orders/1"
          ? json({ ...basePage, page: { ...basePage.page, trashed: true } })
          : undefined,
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_infolist/orders/1"
          ? json({ ...baseRecord, can: { update: true, delete: false, trashed: true } })
          : undefined,
    ];

    renderPanel("/admin/orders/1", routes);
    expect(await screen.findByText("Bản ghi này đang nằm trong thùng rác.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Khôi phục" })).toBeNull();
    // Saving would be refused: the record is restored first.
    expect(screen.queryByRole("link", { name: "Sửa" })).toBeNull();
  });

  it("shows banner with Restore button on FormPage edit screen when trashed", async () => {
    const user = userEvent.setup();
    const basePage = fixture("page.shop-products-edit") as Page;
    const baseRecord = fixture("record.shop-product") as RecordData;

    const routes: Route[] = [
      (req) =>
        req.method === "GET" &&
        req.url.pathname === "/admin/_schema" &&
        req.url.searchParams.get("page") === "products/15/edit"
          ? json({
              ...basePage,
              page: { ...basePage.page, record_key: "15", title: "Bánh trung thu thập cẩm 2025", trashed: true },
            })
          : undefined,
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_records/products/15"
          ? json({
              ...baseRecord,
              key: "15",
              can: { update: false, delete: false, restore: true, trashed: true },
            })
          : undefined,
      (req) =>
        req.method === "POST" && req.url.pathname === "/admin/_action/products/restore"
          ? json({ notification: { status: "success", title: "Đã khôi phục sản phẩm" } })
          : undefined,
    ];

    const { sent } = renderPanel("/admin/products/15/edit", routes);
    expect(await screen.findByText("Bản ghi này đang nằm trong thùng rác.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Khôi phục" }));
    expect(await screen.findByText("Đã khôi phục sản phẩm")).toBeTruthy();
    expect(sent("POST", "_action/products/restore")[0]?.body).toEqual({ key: "15" });
  });

  it("does not render the banner when page.trashed is absent", async () => {
    renderPanel("/admin/products/1/edit");
    await screen.findByRole("button", { name: "Lưu" });
    expect(screen.queryByText("Bản ghi này đang nằm trong thùng rác.")).toBeNull();
  });
});

// Tests for schema v1.10 empty-state action button (`EmptyState.action`):
// - Shown as a primary native `<a href>` below the description only when a list or relation table is genuinely empty.
// - Hidden when searching, filtering, or viewing trash (keeps "Không có kết quả" + "Xoá lọc").
// - Hidden when `url` fails `isSafeLinkUrl`.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { InfolistRecord, Page, Rows } from "../schema";
import { fixture, json, renderPanel } from "../test-utils/render-panel";

const EMPTY_ROWS: Rows = {
  current_page: 1,
  data: [],
  from: null,
  last_page: 1,
  per_page: 25,
  to: null,
  total: 0,
};

function productsListWithEmptyAction(url = "/admin/categories"): Page {
  const base = fixture("page.shop-products-trashed") as Page;
  return {
    ...base,
    table: {
      ...base.table!,
      empty_state: {
        title: "Chưa có sản phẩm nào",
        description: "Tạo danh mục trước khi thêm sản phẩm.",
        action: {
          label: "Xem danh mục",
          url,
        },
      },
    },
  };
}

describe("empty_state.action on ListPage", () => {
  it("renders a primary native <a href> button when the list table is genuinely empty", async () => {
    const user = userEvent.setup();
    const listPage = productsListWithEmptyAction("/admin/categories");

    const view = renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(listPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/products") return json(EMPTY_ROWS);
        return undefined;
      },
    ]);

    expect(await screen.findByText("Chưa có sản phẩm nào")).toBeTruthy();
    expect(screen.getByText("Tạo danh mục trước khi thêm sản phẩm.")).toBeTruthy();
    const cta = screen.getByRole("link", { name: "Xem danh mục" });
    expect(cta.tagName).toBe("A");
    expect(cta.getAttribute("href")).toBe("/admin/categories");
    expect(cta.className).toContain("bg-brand-fill");

    const navigateSpy = vi.spyOn(view.router, "navigate");
    let seenDefaultPrevented: boolean | null = null;
    const guardJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener("click", guardJsdomNav);
    try {
      await user.click(cta);
    } finally {
      window.removeEventListener("click", guardJsdomNav);
    }
    expect(seenDefaultPrevented).toBe(false);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("hides empty_state.action when search text is active and keeps no-results state", async () => {
    const listPage = productsListWithEmptyAction();
    renderPanel("/admin/products?q=khong-co", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(listPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/products") return json(EMPTY_ROWS);
        return undefined;
      },
    ]);

    expect(await screen.findByText("Không có kết quả")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem danh mục" })).toBeNull();
    expect(screen.queryByText("Chưa có sản phẩm nào")).toBeNull();
  });

  it("hides empty_state.action when a filter value is active", async () => {
    const listPage = productsListWithEmptyAction();
    renderPanel("/admin/products?filter[visible]=true", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(listPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/products") return json(EMPTY_ROWS);
        return undefined;
      },
    ]);

    expect(await screen.findByText("Không có kết quả")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem danh mục" })).toBeNull();
  });

  it("hides empty_state.action when viewing trashed records", async () => {
    const listPage = productsListWithEmptyAction();
    renderPanel("/admin/products?trashed=only", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(listPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/products") return json(EMPTY_ROWS);
        return undefined;
      },
    ]);

    expect(await screen.findByText("Không có kết quả")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem danh mục" })).toBeNull();
  });

  it.each(["javascript:alert(1)", "//x", "/a b"])("hides empty_state.action when URL %j is unsafe", async (badUrl) => {
    const listPage = productsListWithEmptyAction(badUrl);
    renderPanel("/admin/products", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(listPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/products") return json(EMPTY_ROWS);
        return undefined;
      },
    ]);

    expect(await screen.findByText("Chưa có sản phẩm nào")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem danh mục" })).toBeNull();
  });
});

describe("empty_state.action on RelationTable", () => {
  it("renders the relation empty-state link button when genuinely empty and hides it while searching", async () => {
    const user = userEvent.setup();
    const productView = fixture("page.shop-products-view-tags-empty-action") as Page;
    const infolistRecord: InfolistRecord = {
      key: "1",
      can: { update: true, delete: false },
      data: { name: "Croissant bơ", sku: "BN-0007", price: 35000 },
    };

    renderPanel("/admin/products/1", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(productView);
        if (r.method === "GET" && r.url.pathname === "/admin/_infolist/products/1") return json(infolistRecord);
        if (r.method === "GET" && r.url.pathname === "/admin/_relations/products/1/tags/_rows") {
          return json(EMPTY_ROWS);
        }
        return undefined;
      },
    ]);

    expect(await screen.findByText("Sản phẩm chưa có nhãn")).toBeTruthy();
    expect(screen.getByText("Gắn nhãn để lọc sản phẩm nhanh hơn.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Xem danh sách nhãn" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/admin/tags");
    expect(link.className).toContain("bg-brand-fill");

    // Typing a search query switches to the no-results state and hides the empty-state link button.
    const searchInput = screen.getByRole("searchbox", { name: "Tìm nhãn…" });
    await user.type(searchInput, "ban chay");
    expect(await screen.findByText("Không có kết quả")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem danh sách nhãn" })).toBeNull();
  });
});

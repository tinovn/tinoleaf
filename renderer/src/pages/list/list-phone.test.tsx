// The list page below 768 px: one row for search and round buttons, filters behind one of them, and no empty labels.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page, Rows } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";

beforeEach(() => {
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: !media.includes("min-width"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

function open(change: (page: Page) => void = () => {}, rows?: Rows, path = "/admin/products") {
  const page = structuredClone(fixture("page.shop-products-list")) as Page;
  page.table!.csv_export = { max_rows: 5000 };
  page.table!.header_actions = [
    { type: "custom", name: "calendar", label: "Lịch", link: true, url: "/admin/products?q=moi" },
    { type: "custom", name: "bad", label: "Xấu", link: true, url: "//evil.example" },
  ];
  page.table!.filters = [{ type: "date_range", name: "day", label: "Ngày nhập", presets: true }];
  change(page);
  return renderPanel(path, [
    ({ url }) => (url.pathname === "/admin/_schema" && url.searchParams.get("page") === "products" ? json(page) : undefined),
    ({ url }) => (rows && url.pathname === "/admin/_rows/products" ? json(rows) : undefined),
  ]);
}

describe("list page on a phone", () => {
  it("keeps only the main button, and the rest wait in one menu", async () => {
    const user = userEvent.setup();
    const { router } = open();
    const more = await screen.findByRole("button", { name: "Thêm" });
    expect(screen.getByRole("button", { name: /^Tạo / })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xuất CSV" })).toBeNull();
    await user.click(more);
    const items = within(screen.getByRole("menu", { name: "Thêm" })).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Lịch", "Xuất CSV"]);
    await user.click(items[0]!);
    expect(router.current()).toBe("/admin/products?q=moi");
  });

  it("puts date ranges and their presets behind the round filter button, which counts them", async () => {
    const user = userEvent.setup();
    open(undefined, undefined, "/admin/products?filter[day]=2026-12-01..2026-12-21");
    const button = await screen.findByRole("button", { name: /^Bộ lọc/ });
    expect(button.textContent).toBe("Bộ lọc 1");
    expect(screen.queryByRole("combobox", { name: /Ngày nhập/ })).toBeNull();
    await user.click(button);
    expect(await screen.findByRole("combobox", { name: /Ngày nhập/ })).toBeTruthy();
  });

  it("marks an empty cell so its label goes with it, but not one the user may edit", async () => {
    const rows = structuredClone(fixture("rows.shop-products")) as Rows;
    rows.data = [{ _key: "1", _can: { update: true, delete: true }, name: "Bánh kem", sku: null, price: 5 }];
    open((page) => {
      page.table!.columns = [
        { type: "text", name: "name", label: "Tên" },
        { type: "text", name: "sku", label: "Mã" },
        { type: "money", name: "price", label: "Giá", currency: "VND" },
      ];
    }, rows);
    const row = (await screen.findByText("Bánh kem")).closest("tr")!;
    const marked = row.querySelectorAll("[data-empty-cell]");
    expect([...marked].map((mark) => mark.closest("td")!.cellIndex)).toEqual([
      screen.getByText("Bánh kem").closest("td")!.cellIndex + 1,
    ]);
  });

  it("leaves one way back above the title of a record page", async () => {
    renderPanel("/admin/products/1/edit");
    const trail = await screen.findByRole("navigation", { name: "Vị trí trang" });
    const links = within(trail).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/admin/products"]);
    expect(trail.textContent).toBe(links[0]!.textContent);
  });
});

describe("rows of the list", () => {
  it("end in an arrow when opening is all they do, and in a menu otherwise", async () => {
    const arrows = open((page) => {
      page.table!.actions = [{ type: "edit" }];
      delete page.table!.header_actions;
    });
    const arrow = await screen.findAllByRole("link", { name: /^Mở / });
    expect(arrow[0]!.getAttribute("href")).toMatch(/^\/admin\/products\/[^/]+\/edit$/);
    expect(screen.queryByRole("button", { name: /^Thao tác cho/ })).toBeNull();
    arrows.unmount();

    open((page) => {
      page.table!.actions = [{ type: "edit" }, { type: "delete" }];
    });
    expect((await screen.findAllByRole("button", { name: /^Thao tác cho/ })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /^Mở / })).toBeNull();
  });
});

// List page through the whole app (router, provider, API client): URL ↔ `_rows` parameters and the two empty
// states. Fixtures of schema/v1 stand in for the server.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../../api/client";
import { createQueryClient } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { App } from "../../app";
import { ensureLocaleLoaded } from "../../i18n/registry";
import { createRouter } from "../../router";
import type { Boot, Page, Rows } from "../../schema";
import { json, renderPanel } from "../../test-utils/render-panel";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const fixture = (name: string) => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as unknown;
const boot = fixture("boot.shop") as Boot;

function setup(path: string, rows: unknown = fixture("rows.shop-products")) {
  window.history.replaceState(null, "", path);
  const requests: URL[] = [];
  const fetch = async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://panel.test");
    requests.push(url);
    const body = url.pathname.endsWith("/_schema")
      ? fixture("page.shop-products-list")
      : url.pathname.includes("/_options/")
        ? fixture("options.shop-categories")
        : rows;
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const router = createRouter();
  const api = createApiClient({
    base: boot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch,
    cookie: () => "",
  });
  render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);
  const rowsRequests = () => requests.filter((u) => u.pathname === "/admin/_rows/products");
  return { router, rowsRequests };
}

const params = (url: URL | undefined) => Object.fromEntries(url?.searchParams ?? []);

describe("list page", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
  });

  it("loads _rows with the URL state and draws the rows", async () => {
    const { rowsRequests } = setup("/admin/products?q=banh&sort=price&dir=desc&page=2&filter%5Bvisible%5D=true");
    expect(await screen.findByText("Bánh kem dâu 20 cm")).toBeTruthy();
    expect(params(rowsRequests()[0])).toEqual({
      page: "2",
      per_page: "25",
      sort: "price",
      dir: "desc",
      q: "banh",
      "filter[visible]": "true",
    });
    expect(screen.getByRole("heading", { name: "Sản phẩm" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tạo sản phẩm" })).toBeTruthy();
    expect(screen.queryByText("24 sản phẩm")).toBeNull();
  });

  it("shows the record count under the title when nothing is filtered", async () => {
    setup("/admin/products");
    expect(await screen.findByText("24 sản phẩm")).toBeTruthy();
  });

  it.each([
    ["vi", "24 ảnh"],
    ["en", "24 kho ảnh"],
  ])("counts with the name of one record in Vietnamese and the plural in English (%s)", async (locale, count) => {
    window.localStorage.setItem("tinoleaf.locale", locale);
    await ensureLocaleLoaded("en");
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    Object.assign(page.page.resource!, { label: "Kho ảnh", singular_label: "ảnh" });
    renderPanel("/admin/products", [({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined)]);
    expect(await screen.findByText(count)).toBeTruthy();
  });

  it("names a row by _title in its menu and its delete dialog, never by the key", async () => {
    const user = userEvent.setup();
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    const rows = structuredClone(fixture("rows.shop-products")) as Rows;
    page.table!.columns = [{ type: "date", name: "day", label: "Ngày", format: "date" }];
    rows.data = [{ _key: "bdd77d16-6f0b-4a55-9d43-0d2f7c1be901", _can: { update: true, delete: true }, _title: "Trần Thu Hà, 21/12/2026", day: "2026-12-21" }];
    renderPanel("/admin/products", [
      ({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined),
      ({ url }) => (url.pathname === "/admin/_rows/products" ? json(rows) : undefined),
    ]);
    await user.click(await screen.findByRole("button", { name: /Trần Thu Hà, 21\/12\/2026/ }));
    await user.click(screen.getByRole("menuitem", { name: "Xoá" }));
    expect((await screen.findByRole("dialog")).textContent).toContain("Trần Thu Hà, 21/12/2026");
    expect(document.body.textContent).not.toContain("bdd77d16");
  });

  it("opens links of the page header: in the panel without a page load, elsewhere in a new tab, and never unsafe ones", async () => {
    const user = userEvent.setup();
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    const link = (name: string, label: string, url: string, new_tab?: true) =>
      ({ type: "custom", name, label, link: true, url, ...(new_tab && { new_tab }) }) as const;
    page.table!.header_actions = [
      link("calendar", "Lịch", "/admin/products?q=moi"),
      link("guide", "Hướng dẫn", "https://example.com/bai?so=1", true),
      link("bad", "Xấu", "javascript:alert(1)"),
      link("host", "Máy khác", "//evil.example"),
    ];
    const { router } = renderPanel("/admin/products", [({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined)]);
    const guide = await screen.findByRole("link", { name: /Hướng dẫn/ });
    expect([guide.getAttribute("href"), guide.getAttribute("target"), guide.getAttribute("rel")]).toEqual([
      "https://example.com/bai?so=1",
      "_blank",
      "noopener noreferrer",
    ]);
    expect(screen.queryByText("Xấu")).toBeNull();
    expect(screen.queryByText("Máy khác")).toBeNull();
    await user.click(screen.getByRole("link", { name: "Lịch" }));
    expect(router.current()).toBe("/admin/products?q=moi");
  });

  it("sorting by a column updates the URL and asks _rows again", async () => {
    const user = userEvent.setup();
    const { router, rowsRequests } = setup("/admin/products");
    await screen.findByText("Croissant bơ");
    const header = screen.getByRole("columnheader", { name: /Giá bán/ });
    await user.click(within(header).getByRole("button"));
    await waitFor(() => expect(router.current()).toBe("/admin/products?sort=price&dir=asc"));
    await waitFor(() => expect(params(rowsRequests().at(-1))).toMatchObject({ sort: "price", dir: "asc" }));
    expect(header.getAttribute("aria-sort")).toBe("ascending");
  });

  it("a filter updates the URL, goes back to page 1 and is undone by the back button", async () => {
    const user = userEvent.setup();
    const { router, rowsRequests } = setup("/admin/products?page=3");
    await screen.findByText("Croissant bơ");
    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Hiện" }), "false");
    await waitFor(() => expect(router.current()).toBe("/admin/products?filter%5Bvisible%5D=false"));
    await waitFor(() => expect(params(rowsRequests().at(-1))).toMatchObject({ "filter[visible]": "false" }));
    expect(params(rowsRequests().at(-1)).page).toBeUndefined();
    act(() => window.history.back());
    await waitFor(() => expect(router.current()).toBe("/admin/products?page=3"));
  });

  it("selected rows show a count and are cleared when the page changes", async () => {
    const user = userEvent.setup();
    const { router } = setup("/admin/products");
    await screen.findByText("Croissant bơ");
    await user.click(screen.getAllByRole("checkbox", { name: /Chọn hàng/ })[0]!);
    expect(screen.getByText("1 đã chọn")).toBeTruthy();
    act(() => router.navigate("/admin/products?page=2"));
    await waitFor(() => expect(screen.queryByText("1 đã chọn")).toBeNull());
  });

  it("has no checkboxes without a bulk action, and still exports from the page header", async () => {
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    page.table!.bulk_actions = [];
    page.table!.csv_export = { max_rows: 1000 };
    renderPanel("/admin/products", [({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined)]);
    await screen.findByText("Bánh kem dâu 20 cm");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getByRole("button", { name: /Xuất CSV/ })).toBeTruthy();
  });

  it("empty list: the resource's empty state with the create button", async () => {
    setup("/admin/products", fixture("rows.empty"));
    expect(await screen.findByText("Chưa có sản phẩm")).toBeTruthy();
    expect(screen.getByText("Bấm Thêm sản phẩm để tạo sản phẩm đầu tiên.")).toBeTruthy();
    expect(screen.queryByText("Không có kết quả")).toBeNull();
  });

  it("empty while searching: no results and a clear button, not the empty state", async () => {
    const user = userEvent.setup();
    const { router } = setup("/admin/products?q=zzz", fixture("rows.empty"));
    expect(await screen.findByText("Không có kết quả")).toBeTruthy();
    expect(screen.queryByText("Chưa có sản phẩm")).toBeNull();
    await user.click(screen.getAllByRole("button", { name: "Xoá lọc" })[0]!);
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
  });

  it("loads the choices of a filter without static options from _options", async () => {
    const user = userEvent.setup();
    setup("/admin/products");
    await screen.findByText("Croissant bơ");
    await user.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog", { name: "Bộ lọc" });
    const select = within(dialog).getByRole("combobox", { name: "Danh mục" });
    await waitFor(() => expect(within(select).getAllByRole("option").length).toBeGreaterThan(1));
    expect(within(select).getAllByRole("option")[0]!.textContent).toBe("Danh mục: tất cả");
  });
});

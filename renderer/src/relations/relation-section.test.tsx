// Relation Managers tests:
// - API client URL/verb/body contract for all 7 `_relations` methods
// - Parent form isolation: typing unsaved input in parent edit form → creating/editing child in modal dialog
//   keeps parent unsaved input intact and NEVER triggers parent form submission
// - Never rendered on create page; rendered below Infolist on view page (read-only by default)
// - 1 relation renders Card directly ("Tạo <con>" / "Thêm <con>"); >= 2 relations render PageTabs with loaded count
// - belongs_to_many attach via Combobox + single & bulk detach with confirmation
// - has_many delete, 422 validation errors inside dialog, closeOnBackdrop={false}, search, pagination 10/25/50, 4 states.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";
import { createQueryClient } from "../api/queries";
import { createSessionGuard } from "../api/session-guard";
import { App } from "../app";
import { createRouter } from "../router";
import type { Boot, InfolistRecord, Page, RecordData, Rows } from "../schema";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const fixture = <T,>(name: string): T => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as T;
const boot = fixture<Boot>("boot.shop");
const meDoc = fixture("me.admin");

function json(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), { status });
}

function renderApp(
  path: string,
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
) {
  window.history.replaceState(null, "", path);
  const router = createRouter();
  const calls: Array<{ method: string; path: string; search: string; body?: unknown }> = [];
  const api = createApiClient({
    base: boot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: async (input, init) => {
      const url = new URL(String(input), "http://panel.test");
      calls.push({
        method: init?.method ?? "GET",
        path: url.pathname,
        search: url.search,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return handler(url, init);
    },
    cookie: () => "XSRF-TOKEN=tok",
  });
  const view = render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);
  return { router, calls, container: view.container };
}

function customerRecord(): RecordData {
  return {
    key: "1",
    data: { name: "Lan Nguyễn", email: "lan@example.com", phone: "0901234567" },
    can: { update: true, delete: false },
  };
}

function productRecord(): RecordData {
  return {
    key: "1",
    data: { name: "Bánh kem dâu 20 cm", sku: "BK-0142", price: 390000 },
    can: { update: true, delete: false },
  };
}

function sampleOrderRows(items?: Rows["data"]): Rows {
  const data = items ?? [
    {
      _key: "101",
      _can: { view: true, update: true, delete: true },
      code: "DH-10482",
      total: 450000,
      status: "paid",
      placed_at: "2026-12-14T02:30:00Z",
    },
    {
      _key: "102",
      _can: { view: true, update: true, delete: true },
      code: "DH-10485",
      total: 220000,
      status: "new",
      placed_at: "2026-12-15T03:00:00Z",
    },
  ];
  return {
    current_page: 1,
    data,
    from: data.length ? 1 : null,
    to: data.length ? data.length : null,
    last_page: 1,
    per_page: 10,
    total: data.length,
  };
}

function sampleTagRows(items?: Rows["data"]): Rows {
  const data = items ?? [
    { _key: "1", _can: { view: true, update: false, delete: false }, name: "Bán chạy", slug: "ban-chay" },
    { _key: "2", _can: { view: true, update: false, delete: false }, name: "Ít ngọt", slug: "it-ngot" },
  ];
  return {
    current_page: 1,
    data,
    from: data.length ? 1 : null,
    to: data.length ? data.length : null,
    last_page: 1,
    per_page: 10,
    total: data.length,
  };
}

describe("relation API client methods", () => {
  it("calls all 7 _relations endpoints with exact HTTP verbs, query params, and JSON payloads", async () => {
    const sent: Array<{ url: string; method: string; body?: unknown }> = [];
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
      fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        sent.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url.endsWith("/_me")) return json(meDoc);
        if (method === "DELETE") return json(undefined, 204);
        return json({ data: [] });
      }) as unknown as typeof globalThis.fetch,
      cookie: () => "XSRF-TOKEN=abc",
    });

    await api.relationRows("customers", "1", "orders", { page: 2, per_page: 25, sort: "total", dir: "desc", q: " 104 " });
    await api.relationCreate("customers", "1", "orders", { code: "DH-9", total: 100000 });
    await api.relationUpdate("customers", "1", "orders", "101", { total: 500000 });
    await api.relationRemove("customers", "1", "orders", "101");
    await api.relationAttachOptions("products", "1", "tags", { q: " ngot " });
    await api.relationAttach("products", "1", "tags", "3");
    await api.relationDetach("products", "1", "tags", ["1", "2"]);

    const nonMe = sent.filter((c) => !c.url.endsWith("/_me"));
    expect(nonMe).toEqual([
      {
        method: "GET",
        url: "/admin/_relations/customers/1/orders/_rows?page=2&per_page=25&sort=total&dir=desc&q=104",
        body: undefined,
      },
      {
        method: "POST",
        url: "/admin/_relations/customers/1/orders/_records",
        body: { code: "DH-9", total: 100000 },
      },
      {
        method: "PATCH",
        url: "/admin/_relations/customers/1/orders/_records/101",
        body: { total: 500000 },
      },
      {
        method: "DELETE",
        url: "/admin/_relations/customers/1/orders/_records/101",
        body: undefined,
      },
      {
        method: "GET",
        url: "/admin/_relations/products/1/tags/_attach-options?q=ngot",
        body: undefined,
      },
      {
        method: "POST",
        url: "/admin/_relations/products/1/tags/_attach",
        body: { id: "3" },
      },
      {
        method: "POST",
        url: "/admin/_relations/products/1/tags/_detach",
        body: { ids: ["1", "2"] },
      },
    ]);
  });
});

describe("RelationManagersSection on edit, create, and view pages", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("keeps unsaved parent form text intact and never submits parent form when creating a child record", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-customer-relations");
    const ordersList = [...sampleOrderRows().data];

    const { calls } = renderApp("/admin/customers/1/edit", (url, init) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(pageDoc);
      if (url.pathname === "/admin/_records/customers/1" && (init?.method ?? "GET") === "GET") {
        return json(customerRecord());
      }
      if (url.pathname === "/admin/_relations/customers/1/orders/_rows") {
        return json(sampleOrderRows(ordersList));
      }
      if (url.pathname === "/admin/_relations/customers/1/orders/_records" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { code: string; total: number };
        ordersList.unshift({
          _key: "103",
          _can: { view: true, update: true, delete: true },
          code: body.code,
          total: body.total,
          status: "new",
          placed_at: "2026-12-15T10:00:00Z",
        });
        return json({ key: "103" }, 201);
      }
      return json({ message: "Not Found" }, 404);
    });

    // Wait for parent form + child relation card to render.
    const parentNameInput = (await screen.findByLabelText(/Họ và tên/)) as HTMLInputElement;
    expect(parentNameInput.value).toBe("Lan Nguyễn");
    expect(await screen.findByText("DH-10482")).toBeTruthy();

    // Single relation: rendered directly as Card (no PageTabs tablist).
    expect(screen.queryByRole("tablist", { name: "Bản ghi liên quan" })).toBeNull();

    // Type unsaved text in the parent form without saving.
    await user.clear(parentNameInput);
    await user.type(parentNameInput, "Lan Nguyễn đang sửa");
    expect(parentNameInput.value).toBe("Lan Nguyễn đang sửa");

    // Open "Tạo đơn hàng" modal dialog.
    await user.click(screen.getByRole("button", { name: "Tạo đơn hàng" }));
    const dialog = await screen.findByRole("dialog", { name: "Tạo đơn hàng" });

    // closeOnBackdrop={false}: clicking backdrop scrim must NOT close the dialog.
    const scrim = dialog.previousElementSibling;
    expect(scrim).toBeTruthy();
    fireEvent.click(scrim!);
    expect(screen.getByRole("dialog", { name: "Tạo đơn hàng" })).toBeTruthy();

    // Fill child form and submit.
    await user.type(within(dialog).getByLabelText(/Mã đơn/), "DH-10999");
    await user.type(within(dialog).getByLabelText(/Tổng/), "350000");
    await user.click(within(dialog).getByRole("button", { name: "Tạo đơn hàng" }));

    // Child dialog closes and new child row appears.
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("DH-10999")).toBeTruthy();

    // CRITICAL: parent unsaved text is STILL intact and parent PATCH was NEVER called!
    expect(parentNameInput.value).toBe("Lan Nguyễn đang sửa");
    expect(calls.filter((c) => c.method === "PATCH" && c.path === "/admin/_records/customers/1")).toHaveLength(0);
    expect(calls.filter((c) => c.method === "POST" && c.path === "/admin/_relations/customers/1/orders/_records")).toHaveLength(1);
  }, 15_000);

  it("keeps unsaved parent form text intact and never submits parent form when editing a child record", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-customer-relations");
    const ordersList = [...sampleOrderRows().data];

    const { calls } = renderApp("/admin/customers/1/edit", (url, init) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(pageDoc);
      if (url.pathname === "/admin/_records/customers/1" && (init?.method ?? "GET") === "GET") {
        return json(customerRecord());
      }
      if (url.pathname === "/admin/_relations/customers/1/orders/_rows") {
        return json(sampleOrderRows(ordersList));
      }
      if (url.pathname === "/admin/_relations/customers/1/orders/_records/101" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { code?: string; total?: number };
        const row = ordersList.find((r) => r._key === "101");
        if (row && body.total !== undefined) row.total = body.total;
        return json({ key: "101" });
      }
      return json({ message: "Not Found" }, 404);
    });

    const parentNameInput = (await screen.findByLabelText(/Họ và tên/)) as HTMLInputElement;
    expect(await screen.findByText("DH-10482")).toBeTruthy();

    await user.clear(parentNameInput);
    await user.type(parentNameInput, "Lan Nguyễn chưa lưu");

    // Edit an existing child row via row menu -> modal dialog.
    const row101 = screen.getByText("DH-10482").closest("tr")!;
    await user.click(within(row101).getByRole("button", { name: "Thao tác" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sửa" }));
    const editDialog = await screen.findByRole("dialog", { name: "Sửa đơn hàng" });
    const totalInput = within(editDialog).getByLabelText(/Tổng/);
    await user.clear(totalInput);
    await user.type(totalInput, "480000");
    await user.click(within(editDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("480.000 đ")).toBeTruthy();

    // Parent form still untouched and never submitted!
    expect(parentNameInput.value).toBe("Lan Nguyễn chưa lưu");
    expect(calls.filter((c) => c.method === "PATCH" && c.path === "/admin/_records/customers/1")).toHaveLength(0);
    expect(calls.filter((c) => c.method === "PATCH" && c.path === "/admin/_relations/customers/1/orders/_records/101")).toHaveLength(1);
  }, 15_000);

  it("says why a child is not deleted when its parent went to the trash meanwhile", async () => {
    const user = userEvent.setup();
    const reason = "Bản ghi chứa danh sách này đang nằm trong thùng rác. Hãy khôi phục bản ghi đó trước.";
    renderApp("/admin/customers/1/edit", (url, init) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(fixture<Page>("page.shop-customer-relations"));
      if (url.pathname === "/admin/_records/customers/1") return json(customerRecord());
      if (url.pathname === "/admin/_relations/customers/1/orders/_rows") return json(sampleOrderRows());
      if (init?.method === "DELETE") return json({ message: reason }, 409);
      return json({ message: "Not Found" }, 404);
    });
    const row = (await screen.findByText("DH-10482")).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Thao tác" }));
    await user.click(await screen.findByRole("menuitem", { name: "Xóa" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText(reason)).toBeTruthy();
  }, 15_000);

  it("never renders relation managers on a create page", async () => {
    const createPage = structuredClone(fixture<Page>("page.shop-products-create"));
    createPage.relations = fixture<Page>("page.shop-product-tags").relations;

    const { calls } = renderApp("/admin/products/create", (url) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(createPage);
      return json({ message: "Not Found" }, 404);
    });

    expect(await screen.findByRole("heading", { name: createPage.page.title })).toBeTruthy();
    expect(screen.queryByText("Nhãn sản phẩm")).toBeNull();
    expect(calls.filter((c) => c.path.includes("/_relations/"))).toHaveLength(0);
  });

  it("renders read-only relation managers below Infolist on the view page", async () => {
    const viewPage = structuredClone(fixture<Page>("page.shop-order-view"));
    const rel = structuredClone(fixture<Page>("page.shop-customer-relations").relations![0]!);
    rel.can = { create: false, attach: false, detach: false };
    viewPage.relations = [rel];
    const infolistRec = fixture<InfolistRecord>("infolist-record.shop-order");

    renderApp("/admin/orders/1", (url) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(viewPage);
      if (url.pathname === "/admin/_infolist/orders/1") return json(infolistRec);
      if (url.pathname === "/admin/_relations/orders/1/orders/_rows") {
        return json(
          sampleOrderRows([
            {
              _key: "101",
              _can: { view: true, update: false, delete: false },
              code: "DH-10482",
              total: 450000,
              status: "paid",
              placed_at: "2026-12-14T02:30:00Z",
            },
          ]),
        );
      }
      return json({ message: "Not Found" }, 404);
    });

    expect(await screen.findByRole("heading", { name: "Đơn hàng của khách" })).toBeTruthy();
    expect(await screen.findByText("DH-10482")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tạo đơn hàng" })).toBeNull();
  });

  it("renders PageTabs with loaded count when >= 2 relations exist and switches tabs", async () => {
    const user = userEvent.setup();
    const pageDoc = structuredClone(fixture<Page>("page.shop-customer-relations"));
    pageDoc.relations = [
      pageDoc.relations![0]!,
      fixture<Page>("page.shop-product-tags").relations![0]!,
    ];

    renderApp("/admin/customers/1/edit", (url) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(pageDoc);
      if (url.pathname === "/admin/_records/customers/1") return json(customerRecord());
      if (url.pathname === "/admin/_relations/customers/1/orders/_rows") return json(sampleOrderRows());
      if (url.pathname === "/admin/_relations/customers/1/tags/_rows") return json(sampleTagRows());
      return json({ message: "Not Found" }, 404);
    });

    const tablist = await screen.findByRole("tablist", { name: "Bản ghi liên quan" });
    expect(await screen.findByText("DH-10482")).toBeTruthy();

    // Count pill appears on the active tab once loaded.
    const ordersTab = within(tablist).getByRole("tab", { name: /Đơn hàng của khách/ });
    await waitFor(() => {
      expect(ordersTab.textContent).toContain("2");
    });

    // Switch to the second relation tab.
    const tagsTab = within(tablist).getByRole("tab", { name: /Nhãn sản phẩm/ });
    await user.click(tagsTab);
    expect(await screen.findByText("Bán chạy")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thêm nhãn" })).toBeTruthy();
    await waitFor(() => {
      expect(tagsTab.textContent).toContain("2");
    });
  });

  it("supports belongs_to_many attach via Combobox plus single and bulk detach with confirmation", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-product-tags");
    let attached = [...sampleTagRows().data];
    const allTags = [
      { value: "1", label: "Bán chạy" },
      { value: "2", label: "Ít ngọt" },
      { value: "3", label: "Sinh nhật" },
      { value: "4", label: "Giao nhanh" },
    ];

    const { calls } = renderApp("/admin/products/1/edit", (url, init) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(pageDoc);
      if (url.pathname === "/admin/_records/products/1") return json(productRecord());
      if (url.pathname === "/admin/_relations/products/1/tags/_rows") {
        return json(sampleTagRows(attached));
      }
      if (url.pathname === "/admin/_relations/products/1/tags/_attach-options") {
        const q = (url.searchParams.get("q") ?? "").toLowerCase();
        const used = new Set(attached.map((r) => r._key));
        const avail = allTags.filter((o) => !used.has(o.value) && (!q || o.label.toLowerCase().includes(q)));
        return json({ data: avail });
      }
      if (url.pathname === "/admin/_relations/products/1/tags/_attach" && init?.method === "POST") {
        const { id } = JSON.parse(String(init.body)) as { id: string };
        const picked = allTags.find((o) => o.value === id);
        if (picked) {
          attached.push({
            _key: picked.value,
            _can: { view: true, update: false, delete: false },
            name: picked.label,
            slug: `tag-${picked.value}`,
          });
        }
        return json({ notification: { status: "success", title: "Đã thêm nhãn" } });
      }
      if (url.pathname === "/admin/_relations/products/1/tags/_detach" && init?.method === "POST") {
        const { ids } = JSON.parse(String(init.body)) as { ids: string[] };
        const drop = new Set(ids);
        attached = attached.filter((r) => !drop.has(r._key));
        return json({ notification: { status: "success", title: "Đã gỡ nhãn" } });
      }
      return json({ message: "Not Found" }, 404);
    });

    expect(await screen.findByText("Bán chạy")).toBeTruthy();

    // Open AttachDialog via "Thêm nhãn" button.
    await user.click(screen.getByRole("button", { name: "Thêm nhãn" }));
    const dialog = await screen.findByRole("dialog", { name: "Thêm nhãn" });
    const combo = within(dialog).getByRole("combobox");
    await user.click(combo);
    const opt = await screen.findByRole("option", { name: "Sinh nhật" });
    await user.click(opt);
    await user.click(within(dialog).getByRole("button", { name: "Thêm" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("Sinh nhật")).toBeTruthy();
    expect(calls.some((c) => c.path === "/admin/_relations/products/1/tags/_attach")).toBe(true);

    // Single detach via row action menu.
    const row1 = screen.getByText("Bán chạy").closest("tr")!;
    await user.click(within(row1).getByRole("button", { name: "Thao tác" }));
    await user.click(await screen.findByRole("menuitem", { name: "Gỡ" }));
    const confirmOne = await screen.findByRole("dialog", { name: "Gỡ nhãn?" });
    expect(within(confirmOne).getByText(/Bản ghi gốc không bị xóa/)).toBeTruthy();
    await user.click(within(confirmOne).getByRole("button", { name: "Gỡ" }));

    await waitFor(() => {
      expect(screen.queryByText("Bán chạy")).toBeNull();
    });

    // Bulk detach remaining 2 rows.
    const selectAll = screen.getByRole("checkbox", { name: "Chọn tất cả" });
    await user.click(selectAll);
    await user.click(await screen.findByRole("button", { name: "Gỡ đã chọn" }));
    const confirmBulk = await screen.findByRole("dialog", { name: "Gỡ 2 nhãn?" });
    await user.click(within(confirmBulk).getByRole("button", { name: "Gỡ" }));

    // Empty state from fixture appears after detaching all rows.
    expect(await screen.findByText("Chưa gắn nhãn nào")).toBeTruthy();
    const detachCalls = calls.filter((c) => c.path === "/admin/_relations/products/1/tags/_detach");
    expect(detachCalls).toHaveLength(2);
    expect(detachCalls[0]!.body).toEqual({ ids: ["1"] });
    expect(detachCalls[1]!.body).toEqual({ ids: ["2", "3"] });
  });

  it("handles 422 validation errors in child dialog, delete confirmation, error state retry, local search, and 10/25/50 pagination", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-customer-relations");
    let rowsList = [...sampleOrderRows().data];
    let failFirstRows = true;

    const { calls } = renderApp("/admin/customers/1/edit", (url, init) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(pageDoc);
      if (url.pathname === "/admin/_records/customers/1") return json(customerRecord());
      if (url.pathname === "/admin/_relations/customers/1/orders/_rows") {
        if (failFirstRows) {
          failFirstRows = false;
          return json({ message: "Server Error" }, 500);
        }
        const q = (url.searchParams.get("q") ?? "").toLowerCase();
        const filtered = q ? rowsList.filter((r) => String(r.code).toLowerCase().includes(q)) : rowsList;
        const base = sampleOrderRows(filtered);
        // Report total > 10 when unfiltered so TablePager renders the 10/25/50 page-size selector.
        if (!q && filtered.length === 2) {
          return json({ ...base, total: 15, last_page: 2 });
        }
        return json(base);
      }
      if (url.pathname === "/admin/_relations/customers/1/orders/_records" && init?.method === "POST") {
        return json({ errors: { code: ["Mã đơn này đã tồn tại."] } }, 422);
      }
      if (url.pathname === "/admin/_relations/customers/1/orders/_records/102" && init?.method === "DELETE") {
        rowsList = rowsList.filter((r) => r._key !== "102");
        return json(undefined, 204);
      }
      return json({ message: "Not Found" }, 404);
    });

    // Error state appears first and recovers on Retry.
    const retryBtn = await screen.findByRole("button", { name: "Thử lại" });
    await user.click(retryBtn);
    expect(await screen.findByText("DH-10482")).toBeTruthy();

    // Pagination select offers 10 / 25 / 50.
    const perPageSelect = screen.getByRole("combobox", { name: /mỗi trang|Số dòng/i });
    const sizeOptions = Array.from(perPageSelect.querySelectorAll("option")).map((o) => o.value);
    expect(sizeOptions).toEqual(["10", "25", "50"]);

    // 422 on child create attaches inline error and keeps modal open with typed value.
    await user.click(screen.getByRole("button", { name: "Tạo đơn hàng" }));
    const dialog = await screen.findByRole("dialog", { name: "Tạo đơn hàng" });
    await user.type(within(dialog).getByLabelText(/Mã đơn/), "DH-10482");
    await user.type(within(dialog).getByLabelText(/Tổng/), "150000");
    await user.click(within(dialog).getByRole("button", { name: "Tạo đơn hàng" }));
    expect(await within(dialog).findByText("Mã đơn này đã tồn tại.")).toBeTruthy();
    expect((within(dialog).getByLabelText(/Mã đơn/) as HTMLInputElement).value).toBe("DH-10482");
    await user.click(within(dialog).getByRole("button", { name: "Hủy" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // Single delete of child row calls DELETE endpoint.
    const row102 = screen.getByText("DH-10485").closest("tr")!;
    await user.click(within(row102).getByRole("button", { name: "Thao tác" }));
    await user.click(await screen.findByRole("menuitem", { name: "Xóa" }));
    const delDialog = await screen.findByRole("dialog", { name: "Xóa đơn hàng?" });
    await user.click(within(delDialog).getByRole("button", { name: "Xóa" }));
    await waitFor(() => {
      expect(screen.queryByText("DH-10485")).toBeNull();
    });
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/admin/_relations/customers/1/orders/_records/102")).toBe(true);

    // Local search filters child rows without altering parent page URL.
    const searchInput = screen.getByPlaceholderText("Tìm đơn hàng…");
    await user.type(searchInput, "10482");
    await waitFor(() => {
      expect(calls.some((c) => c.path === "/admin/_relations/customers/1/orders/_rows" && c.search.includes("q=10482"))).toBe(true);
    });
    expect(window.location.search).toBe("");
  });

  it("renders linked TextColumn cells from row._urls inside RelationTable without SPA router navigation", async () => {
    const user = userEvent.setup();
    const page = fixture<Page>("page.shop-customer-relations");
    page.relations![0]!.table.columns = page.relations![0]!.table.columns.map((c) =>
      c.type === "text" && c.name === "code" ? { ...c, link: "page" as const } : c,
    ) as NonNullable<Page["relations"]>[number]["table"]["columns"];
    const rows = sampleOrderRows();
    rows.data[0]!._urls = { code: "/admin/orders/101" };

    const { router, container } = renderApp("/admin/customers/1/edit", (url) => {
      if (url.pathname === "/admin/_me") return json(meDoc);
      if (url.pathname === "/admin/_schema") return json(page);
      if (url.pathname === "/admin/_records/customers/1") return json(customerRecord());
      if (url.pathname === "/admin/_relations/customers/1/orders/_rows") return json(rows);
      return json({ message: "not found" }, 404);
    });

    const navigateSpy = vi.spyOn(router, "navigate");
    let seenDefaultPrevented: boolean | null = null;
    const stopJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };
    container.addEventListener("click", stopJsdomNav);
    try {
      const codeLink = await screen.findByRole("link", { name: "DH-10482" });
      expect(codeLink.getAttribute("href")).toBe("/admin/orders/101");
      expect(codeLink.querySelector("svg")).toBeNull();
      await user.click(codeLink);
      expect(seenDefaultPrevented).toBe(false);
      expect(navigateSpy).not.toHaveBeenCalled();
    } finally {
      container.removeEventListener("click", stopJsdomNav);
    }
  });
});

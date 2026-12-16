// ListPage integration tests for v1.7 filter defaults:
// - Missing URL params apply defaults and materialize them in the URL + active FilterBar strip + _rows request.
// - Clearing a defaulted filter writes empty `filter[name]=` so reload stays "all".
// - Clicking "Xoá lọc" restores defaults (not empty) while clearing search and non-defaulted filters.
// - CSV export forwards the active filters (defaulted or cleared).
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

function ordersDefaultRoutes(options?: { withCsv?: boolean; emptyRows?: boolean; extra?: Route[] }): Route[] {
  const pageDoc = structuredClone(fixture("page.shop-orders-filter-defaults")) as Page;
  if (options?.withCsv && pageDoc.table) {
    pageDoc.table.csv_export = { filename: "don-hang.csv", max_rows: 1000 };
  }
  const rowsBody = options?.emptyRows ? fixture("rows.empty") : fixture("rows.shop-orders");
  return [
    ...(options?.extra ?? []),
    (req) =>
      req.method === "GET" &&
      req.url.pathname === "/admin/_schema" &&
      req.url.searchParams.get("page") === "orders"
        ? json(pageDoc)
        : undefined,
    (req) =>
      req.method === "GET" && req.url.pathname === "/admin/_rows/orders" ? json(rowsBody) : undefined,
  ];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ListPage filter defaults", () => {
  it("applies default filters when URL is empty, writes them to URL, shows active strip, and forwards to _rows", async () => {
    const { router, sent } = renderPanel("/admin/orders", ordersDefaultRoutes());

    expect(await screen.findByText("10482")).toBeTruthy();
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false"));

    const firstRows = sent("GET", "_rows/orders")[0]!;
    expect(firstRows.url.searchParams.get("filter[status]")).toBe("pending");
    expect(firstRows.url.searchParams.get("filter[paid]")).toBe("false");

    expect(screen.getByText("Trạng thái: Chờ xác nhận")).toBeTruthy();
    expect(screen.getByText("Thanh toán: Chưa thanh toán")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Thanh toán" }) as HTMLSelectElement).value).toBe("false");
  });

  it("keeps filter[name]= empty in URL when user clears a defaulted filter and preserves 'all' on reload", async () => {
    const user = userEvent.setup();
    const { router, sent, unmount } = renderPanel("/admin/orders", ordersDefaultRoutes());

    expect(await screen.findByText("10482")).toBeTruthy();
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false"));

    // Remove status filter from active strip: URL holds empty `filter[status]=`.
    await user.click(screen.getByRole("button", { name: "Bỏ lọc Trạng thái: Chờ xác nhận" }));
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=&filter%5Bpaid%5D=false"));
    await waitFor(() => {
      const last = sent("GET", "_rows/orders").at(-1)!;
      expect(last.url.searchParams.get("filter[status]")).toBeNull();
      expect(last.url.searchParams.get("filter[paid]")).toBe("false");
    });

    // Clear paid select to "all" as well.
    await user.selectOptions(screen.getByRole("combobox", { name: "Thanh toán" }), "");
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=&filter%5Bpaid%5D="));
    const clearedUrl = router.current();
    unmount();

    // Reloading the URL keeps both filters as "all" without re-applying defaults.
    const reloaded = renderPanel(clearedUrl, ordersDefaultRoutes());
    expect(await screen.findByText("10482")).toBeTruthy();
    expect(reloaded.router.current()).toBe("/admin/orders?filter%5Bstatus%5D=&filter%5Bpaid%5D=");
    expect((screen.getByRole("combobox", { name: "Thanh toán" }) as HTMLSelectElement).value).toBe("");
    const reloadRows = reloaded.sent("GET", "_rows/orders")[0]!;
    expect(reloadRows.url.searchParams.get("filter[status]")).toBeNull();
    expect(reloadRows.url.searchParams.get("filter[paid]")).toBeNull();
  });

  it("restores defaults (not empty) when clicking Xoá lọc in FilterBar and in DataTable noResults", async () => {
    const user = userEvent.setup();
    const { router, unmount } = renderPanel(
      "/admin/orders?q=104&filter%5Bstatus%5D=done&filter%5Bpaid%5D=",
      ordersDefaultRoutes(),
    );

    expect(await screen.findByText("10482")).toBeTruthy();
    expect(screen.getByText("Trạng thái: Hoàn tất")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Xoá lọc" }));
    await waitFor(() => expect(router.current()).toBe("/admin/orders?filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false"));
    expect(screen.getByText("Trạng thái: Chờ xác nhận")).toBeTruthy();
    expect(screen.getByText("Thanh toán: Chưa thanh toán")).toBeTruthy();
    unmount();

    // Also verify DataTable noResults "Xoá lọc" button resets back to defaults.
    const empty = renderPanel(
      "/admin/orders?q=khongco&filter%5Bstatus%5D=done&filter%5Bpaid%5D=",
      ordersDefaultRoutes({ emptyRows: true }),
    );
    expect(await screen.findByText("Không có kết quả")).toBeTruthy();
    const clearButtons = screen.getAllByRole("button", { name: "Xoá lọc" });
    await user.click(clearButtons.at(-1)!);
    await waitFor(() =>
      expect(empty.router.current()).toBe("/admin/orders?filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false"),
    );
  });

  it("forwards active default filters to CSV export and omits cleared ones", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:orders-csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const exportRoute: Route = (req) =>
      req.method === "GET" && req.url.pathname === "/admin/_export/orders"
        ? new Response("Mã đơn\r\n10482\r\n", { status: 200 })
        : undefined;

    const { sent } = renderPanel("/admin/orders", ordersDefaultRoutes({ withCsv: true, extra: [exportRoute] }));
    expect(await screen.findByText("10482")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    await waitFor(() => expect(sent("GET", "_export/orders")).toHaveLength(1));
    expect(sent("GET", "_export/orders")[0]!.url.searchParams.get("filter[status]")).toBe("pending");
    expect(sent("GET", "_export/orders")[0]!.url.searchParams.get("filter[paid]")).toBe("false");

    await user.click(screen.getByRole("button", { name: "Bỏ lọc Trạng thái: Chờ xác nhận" }));
    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    await waitFor(() => expect(sent("GET", "_export/orders")).toHaveLength(2));
    expect(sent("GET", "_export/orders")[1]!.url.searchParams.get("filter[status]")).toBeNull();
    expect(sent("GET", "_export/orders")[1]!.url.searchParams.get("filter[paid]")).toBe("false");
  });
});

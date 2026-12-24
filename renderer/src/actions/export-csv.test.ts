import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ListState } from "../pages/list/use-list-params";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import type { Page } from "../schema";
import { buildExportCsvParams, triggerBlobDownload } from "./export-csv";

function ordersCsvRoutes(extra: Route[] = []): Route[] {
  return [
    ...extra,
    (req) =>
      req.method === "GET" &&
      req.url.pathname === "/admin/_schema" &&
      req.url.searchParams.get("page") === "orders"
        ? json(fixture("page.shop-orders-csv"))
        : undefined,
    (req) =>
      req.method === "GET" && req.url.pathname === "/admin/_rows/orders"
        ? json(fixture("rows.shop-orders"))
        : undefined,
  ];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildExportCsvParams", () => {
  const baseState: ListState = {
    page: 2,
    pageSize: 25,
    cursor: null,
    sort: { key: "placed_at", dir: "desc" },
    filters: { status: "paid" },
    q: "  lan ",
    trashed: "only",
  };

  it("includes active q, filters, sort, dir and trashed when exporting all matching rows", () => {
    expect(buildExportCsvParams(baseState)).toEqual({
      q: "lan",
      filter: { status: "paid" },
      sort: "placed_at",
      dir: "desc",
      trashed: "only",
    });
  });

  it("sends ids[] (plus trashed when active) instead of filters when exporting selected rows", () => {
    expect(buildExportCsvParams(baseState, ["1", "2"])).toEqual({
      ids: ["1", "2"],
      trashed: "only",
    });
    expect(buildExportCsvParams({ ...baseState, trashed: undefined }, ["1"])).toEqual({
      ids: ["1"],
    });
  });

  it("rejects more than 100 selected keys", () => {
    const keys = Array.from({ length: 101 }, (_, i) => String(i + 1));
    expect(() => buildExportCsvParams(baseState, keys)).toThrow(/1 to 100/);
  });
});

describe("triggerBlobDownload", () => {
  it("downloads in the same tab via an object URL anchor without target=_blank", () => {
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:csv-test");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clicked: Array<{ href: string; download: string; target: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download, target: this.target });
    });

    triggerBlobDownload(new Blob(["a,b\n1,2\n"], { type: "text/csv" }), "don-hang.csv");

    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual([{ href: "blob:csv-test", download: "don-hang.csv", target: "" }]);
    expect(revokeUrl).not.toHaveBeenCalled();
  });
});

describe("CSV export on ListPage", () => {
  it("renders Xuất CSV on header, forwards active filters/search/sort, and downloads blob", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:orders-csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });

    const exportRoute: Route = (req) =>
      req.method === "GET" && req.url.pathname === "/admin/_export/orders"
        ? new Response("\uFEFFMã đơn,Khách hàng\r\n10482,Lan Nguyễn\r\n", {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="don-hang-loc.csv"',
            },
          })
        : undefined;

    const { sent } = renderPanel("/admin/orders?q=lan&filter%5Bstatus%5D=paid&sort=total&dir=asc", ordersCsvRoutes([exportRoute]));
    await screen.findByText("10482");

    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));

    await waitFor(() => expect(downloads).toEqual(["don-hang-loc.csv"]));
    const req = sent("GET", "_export/orders")[0]!;
    expect(req.url.searchParams.get("q")).toBe("lan");
    expect(req.url.searchParams.get("filter[status]")).toBe("paid");
    expect(req.url.searchParams.get("sort")).toBe("total");
    expect(req.url.searchParams.get("dir")).toBe("asc");
  });

  it("shows Xuất N dòng đã chọn on the bulk bar and exports ids[]", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:orders-selected");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });

    const exportRoute: Route = (req) =>
      req.method === "GET" && req.url.pathname === "/admin/_export/orders"
        ? new Response("Mã đơn\r\n10482\r\n", { status: 200 })
        : undefined;

    // Rows can be ticked because the table has a bulk action; the export of the ticked rows comes along.
    const page = structuredClone(fixture("page.shop-orders-csv")) as Page;
    page.page.can.delete = true;
    page.table!.bulk_actions = [{ type: "bulk_delete" }];
    const pageRoute: Route = (req) => (req.url.pathname === "/admin/_schema" ? json(page) : undefined);
    const { sent } = renderPanel("/admin/orders", ordersCsvRoutes([exportRoute, pageRoute]));
    await screen.findByText("10482");

    const boxes = screen.getAllByRole("checkbox", { name: /Chọn hàng/ });
    await user.click(boxes[0]!);
    await user.click(boxes[1]!);

    await user.click(screen.getByRole("button", { name: "Xuất 2 dòng đã chọn" }));

    await waitFor(() => expect(downloads).toEqual(["don-hang.csv"]));
    const req = sent("GET", "_export/orders")[0]!;
    expect(req.url.searchParams.getAll("ids[]")).toEqual(["1", "2"]);
  });

  it("shows Vietnamese toast on 403 and 429 export errors", async () => {
    const user = userEvent.setup();
    let attempt = 0;
    const failRoute: Route = (req) => {
      if (req.method !== "GET" || req.url.pathname !== "/admin/_export/orders") return undefined;
      attempt++;
      if (attempt === 1) return json({ message: "Forbidden" }, 403);
      return json({ message: "Too Many Requests" }, 429, { "Retry-After": "30" });
    };

    renderPanel("/admin/orders", ordersCsvRoutes([failRoute]));
    await screen.findByText("10482");

    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(await screen.findByText("Tài khoản của bạn không được xuất tệp CSV cho tài nguyên này.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(await screen.findByText("Thử lại sau 30 giây.")).toBeTruthy();
  });

  it("shows the text the app wrote for the user, and no other text of the server", async () => {
    const user = userEvent.setup();
    const wait = "Đang chuẩn bị bộ tìm. Thử lại sau ít phút.";
    let marked = true;
    renderPanel(
      "/admin/orders",
      ordersCsvRoutes([
        (req) => {
          if (req.url.pathname !== "/admin/_export/orders") return undefined;
          return marked
            ? json({ message: wait }, 503, { "X-Tinoleaf-User-Message": "1" })
            : json({ message: "SECRET /var/index" }, 503);
        },
      ]),
    );
    await screen.findByText("10482");

    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(await screen.findByText(wait)).toBeTruthy();

    marked = false;
    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(await screen.findByText("Máy chủ đang gặp lỗi. Thử lại sau ít phút.")).toBeTruthy();
    expect(screen.queryByText(/SECRET/)).toBeNull();
  });
});

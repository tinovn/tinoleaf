import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

function productsCsvRoutes(extra: Route[] = []): Route[] {
  return [
    ...extra,
    (req) =>
      req.method === "GET" &&
      req.url.pathname === "/admin/_schema" &&
      req.url.searchParams.get("page") === "products"
        ? json(fixture("page.shop-products-csv"))
        : undefined,
  ];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ImportCsvDialog on ListPage", () => {
  it("opens dialog with closeOnBackdrop disabled, places CSV buttons before Create, and downloads template", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:tpl");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });

    const templateRoute: Route = (req) =>
      req.method === "GET" && req.url.pathname === "/admin/_import/products/template"
        ? new Response("\uFEFFTên sản phẩm,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n", {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="san-pham-mau.csv"',
            },
          })
        : undefined;

    renderPanel("/admin/products", productsCsvRoutes([templateRoute]));
    await screen.findByText("Croissant bơ");

    const importBtn = screen.getByRole("button", { name: "Nhập CSV" });
    const exportBtn = screen.getByRole("button", { name: "Xuất CSV" });
    const createBtn = screen.getByRole("button", { name: "Tạo sản phẩm" });
    expect(importBtn.compareDocumentPosition(exportBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(exportBtn.compareDocumentPosition(createBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(importBtn);
    await screen.findByText("Tên sản phẩm");
    const dialog = screen.getByRole("dialog", { name: "Nhập CSV sản phẩm" });

    // Clicking backdrop does NOT close because closeOnBackdrop={false}.
    const backdrop = dialog.previousElementSibling as HTMLElement;
    await user.click(backdrop);
    expect(screen.getByRole("dialog", { name: "Nhập CSV sản phẩm" })).toBeTruthy();

    // Template link lists declared columns and downloads template blob.
    expect(within(dialog).getByText("Tên sản phẩm")).toBeTruthy();
    expect(within(dialog).getByText("SKU")).toBeTruthy();
    const tplLink = within(dialog).getByRole("link", { name: "Tải tệp mẫu CSV" });
    expect(tplLink.getAttribute("href")).toBe("/admin/_import/products/template");

    await user.click(tplLink);
    await waitFor(() => expect(downloads).toEqual(["san-pham-mau.csv"]));
  });

  it("uploads CSV as FormData, closes on 200 CsvImportResult, shows toast, and reloads table rows", async () => {
    const user = userEvent.setup();
    const importOk: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_import/products"
        ? json(fixture("csv-import-result.ok"))
        : undefined;

    const { sent } = renderPanel("/admin/products", productsCsvRoutes([importOk]));
    await screen.findByText("Croissant bơ");
    const rowsBefore = sent("GET", "_rows/products").length;

    await user.click(screen.getByRole("button", { name: "Nhập CSV" }));
    await screen.findByRole("link", { name: "Tải tệp mẫu CSV" });
    const dialog = screen.getByRole("dialog", { name: "Nhập CSV sản phẩm" });

    const submitBtn = within(dialog).getByRole("button", { name: "Nhập CSV" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    const csvFile = new File(["name,sku,category_id,price,stock\nBánh su kem,BK-099,1,45000,12\n"], "san-pham.csv", {
      type: "text/csv",
    });
    await user.upload(fileInput, csvFile);
    expect(within(dialog).getByText("san-pham.csv")).toBeTruthy();
    expect(submitBtn.disabled).toBe(false);

    await user.click(submitBtn);

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nhập CSV sản phẩm" })).toBeNull());
    expect(await screen.findByText("Đã nhập 3 sản phẩm")).toBeTruthy();
    await waitFor(() => expect(sent("GET", "_rows/products").length).toBeGreaterThan(rowsBefore));

    const post = sent("POST", "_import/products")[0]!;
    expect(post.body).toBeInstanceOf(FormData);
    expect((post.body as FormData).get("file")).toBe(csvFile);
  });

  it("renders per-row errors box and overflow notice when 422 CsvImportFailed has more errors than shown", async () => {
    const user = userEvent.setup();
    const failed = fixture("csv-import-failed.rows") as { row_errors: unknown[] };
    const failedBody = {
      ...failed,
      row_errors: [
        ...failed.row_errors,
        { line: 7, errors: { _row: ["Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem."] } },
      ],
      total_errors: 57,
    };
    const importFail: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_import/products"
        ? json(failedBody, 422)
        : undefined;

    renderPanel("/admin/products", productsCsvRoutes([importFail]));
    await screen.findByText("Croissant bơ");

    await user.click(screen.getByRole("button", { name: "Nhập CSV" }));
    await screen.findByRole("link", { name: "Tải tệp mẫu CSV" });
    const dialog = screen.getByRole("dialog", { name: "Nhập CSV sản phẩm" });
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, new File(["name,sku\nBánh,BK-1\n"], "loi.csv", { type: "text/csv" }));
    await user.click(within(dialog).getByRole("button", { name: "Nhập CSV" }));

    expect(await within(dialog).findByText("Có 57 dòng không hợp lệ — chưa lưu bản ghi nào")).toBeTruthy();
    expect(within(dialog).getByText("Dòng 3 · SKU:")).toBeTruthy();
    expect(within(dialog).getByText("Mã sản phẩm đã tồn tại.")).toBeTruthy();
    expect(within(dialog).getByText("Dòng 5 · ID danh mục:")).toBeTruthy();
    expect(within(dialog).getByText("Dòng 5 · Giá bán (VND):")).toBeTruthy();
    expect(within(dialog).getByText("Dòng 7 · Cả dòng:")).toBeTruthy();
    // 57 total failing rows - 3 shown row_errors = 54 remaining.
    expect(within(dialog).getByText("Còn 54 lỗi khác")).toBeTruthy();
  });

  it("shows whole-file validation banner on 422 ValidationError, 413 payload-too-large, and 429 rate limit", async () => {
    const user = userEvent.setup();
    let step = 0;
    const errorRoute: Route = (req) => {
      if (req.method !== "POST" || req.url.pathname !== "/admin/_import/products") return undefined;
      step++;
      if (step === 1) return json({ message: "Validation failed.", errors: { file: ["Tệp CSV thiếu cột bắt buộc."] } }, 422);
      if (step === 2) return json({ message: "Payload Too Large" }, 413);
      return json({ message: "Too Many Requests" }, 429, { "Retry-After": "40" });
    };

    renderPanel("/admin/products", productsCsvRoutes([errorRoute]));
    await screen.findByText("Croissant bơ");

    await user.click(screen.getByRole("button", { name: "Nhập CSV" }));
    await screen.findByRole("link", { name: "Tải tệp mẫu CSV" });
    const dialog = screen.getByRole("dialog", { name: "Nhập CSV sản phẩm" });
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, new File(["a\n1\n"], "test.csv", { type: "text/csv" }));

    const submitBtn = within(dialog).getByRole("button", { name: "Nhập CSV" });
    await user.click(submitBtn);
    expect(await within(dialog).findByText("Tệp CSV thiếu cột bắt buộc.")).toBeTruthy();

    await user.click(submitBtn);
    expect(await within(dialog).findByText("Tệp vượt quá dung lượng tối đa 2 MB.")).toBeTruthy();

    await user.click(submitBtn);
    expect(await within(dialog).findByText("Thử lại sau 40 giây.")).toBeTruthy();
  });
});

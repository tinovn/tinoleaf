// CSV export and import against the real Shop server (Rust, or Go with E2E_SHOP=go):
// 1. Orders: filter by "Đã thanh toán", click "Xuất CSV", verify filename `don-hang.csv` and UTF-8 Vietnamese CSV.
// 2. Products: open "Nhập CSV", upload a CSV with 1 bad row -> see per-row error table in dialog -> upload fixed
//    CSV -> see success toast and the newly imported products in the table.
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

interface CategoriesRows {
  data: Array<{ _key: string | number; name?: string }>;
}

async function waitTableReady(page: Page, caption: string) {
  const table = page.getByRole("table", { name: caption });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  return table;
}

test("filter paid orders and export don-hang.csv with UTF-8 BOM and Vietnamese content", async ({ page }) => {
  await page.goto("/admin/orders");
  await waitTableReady(page, "Danh sách đơn hàng");

  const filtered = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === "/admin/_rows/orders" && url.searchParams.get("filter[status]") === "paid";
  });
  await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
  await page.getByRole("dialog", { name: "Bộ lọc" }).getByRole("combobox", { name: "Trạng thái" }).selectOption("paid");
  await page.keyboard.press("Escape");
  expect((await filtered).status()).toBe(200);
  await expect(page).toHaveURL(/filter%5Bstatus%5D=paid|filter\[status\]=paid/);

  const downloadPromise = page.waitForEvent("download");
  const exportRes = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === "/admin/_export/orders" && url.searchParams.get("filter[status]") === "paid";
  });
  await page.getByRole("button", { name: "Xuất CSV", exact: true }).click();
  const [download, response] = await Promise.all([downloadPromise, exportRes]);

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  expect(download.suggestedFilename()).toBe("don-hang.csv");

  const filePath = await download.path();
  expect(filePath).not.toBeNull();
  const bytes = await readFile(filePath!);
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));

  const text = bytes.subarray(3).toString("utf8");
  expect(text).not.toContain("\uFFFD");
  const lines = text.split("\r\n").filter((line) => line.length > 0);
  expect(lines[0]).toBe("Đơn,Khách hàng,Số món,Tổng,Trạng thái,Lúc đặt,Ghi chú");
  expect(lines.length).toBeGreaterThan(1);
  for (const row of lines.slice(1)) {
    expect(row).toContain(",Đã thanh toán,");
    expect(row).not.toContain(",Chờ xử lý,");
    expect(row).not.toContain(",Đang giao,");
    expect(row).not.toContain(",Đã huỷ,");
    expect(row).not.toContain(",Hoàn tiền,");
  }
});

test("import products CSV shows row errors for invalid upload then imports fixed rows into the table", async ({ page }) => {
  await page.goto("/admin/products");
  const table = await waitTableReady(page, "Danh sách sản phẩm");

  const categoriesRes = await page.request.get("/admin/_rows/categories", {
    headers: { Accept: "application/json" },
  });
  expect(categoriesRes.status()).toBe(200);
  const categories = (await categoriesRes.json()) as CategoriesRows;
  const categoryId = String(categories.data[0]?._key ?? "");
  expect(categoryId, "seeded category id from /admin/_rows/categories").not.toBe("");

  await page.getByRole("button", { name: "Nhập CSV", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Nhập CSV sản phẩm");

  const badCsv = [
    "\uFEFFTên,SKU,ID danh mục,Giá bán (VND),Tồn kho",
    `Bánh nhập CSV 01,CSV-E2E-01,${categoryId},145000,12`,
    `,CSV-E2E-02,${categoryId},165000,6`,
    `Bánh nhập CSV 03,CSV-E2E-03,${categoryId},185000,`,
  ].join("\r\n") + "\r\n";

  const fileInput = dialog.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: "san-pham-loi.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(badCsv, "utf8"),
  });
  await expect(dialog).toContainText("san-pham-loi.csv");

  const failedImport = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_import/products",
  );
  await dialog.getByRole("button", { name: "Nhập CSV", exact: true }).click();
  expect((await failedImport).status()).toBe(422);

  const errorBox = dialog.getByRole("alert");
  await expect(errorBox).toBeVisible();
  await expect(errorBox).toContainText("Có 1 dòng không hợp lệ — chưa lưu bản ghi nào");
  await expect(errorBox).toContainText("Dòng 3 · Tên:");

  const goodCsv = [
    "\uFEFFTên,SKU,ID danh mục,Giá bán (VND),Tồn kho",
    `Bánh nhập CSV 01,CSV-E2E-01,${categoryId},145000,12`,
    `Bánh nhập CSV 02,CSV-E2E-02,${categoryId},165000,6`,
    `Bánh nhập CSV 03,CSV-E2E-03,${categoryId},185000,`,
  ].join("\r\n") + "\r\n";

  await fileInput.setInputFiles({
    name: "san-pham-dung.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(goodCsv, "utf8"),
  });
  await expect(dialog).toContainText("san-pham-dung.csv");

  const succeededImport = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_import/products",
  );
  await dialog.getByRole("button", { name: "Nhập CSV", exact: true }).click();
  expect((await succeededImport).status()).toBe(200);

  await expect(page.getByText("Đã nhập 3 sản phẩm")).toBeVisible();
  await expect(dialog).toBeHidden();

  const search = page.getByRole("searchbox", { name: /Tìm không cần dấu/ });
  const searched = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === "/admin/_rows/products" && url.searchParams.get("q") === "CSV-E2E";
  });
  await search.fill("CSV-E2E");
  expect((await searched).status()).toBe(200);

  await expect(table.getByRole("cell", { name: "Bánh nhập CSV 01", exact: true })).toBeVisible();
  await expect(table.getByRole("cell", { name: "Bánh nhập CSV 02", exact: true })).toBeVisible();
  await expect(table.getByRole("cell", { name: "Bánh nhập CSV 03", exact: true })).toBeVisible();
});

// Product single delete and bulk delete against the real Shop server: create three products through the UI,
// cancel then confirm row-menu delete for the first, and bulk-delete the other two with confirmation and toast.
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

interface DraftProduct {
  name: string;
  sku: string;
  price: string;
}

const PRODUCTS: readonly DraftProduct[] = [
  { name: "Bánh thử xoá 1", sku: "E2E-DEL-001", price: "110000" },
  { name: "Bánh thử xoá 2", sku: "E2E-DEL-002", price: "120000" },
  { name: "Bánh thử xoá 3", sku: "E2E-DEL-003", price: "130000" },
];

async function createProduct(page: Page, product: DraftProduct) {
  await page.goto("/admin/products/create");
  await expect(page.getByRole("textbox", { name: "Tên" })).toBeVisible();

  await page.getByRole("textbox", { name: "Tên" }).fill(product.name);
  await page.getByRole("textbox", { name: "SKU" }).fill(product.sku);

  const category = page.getByRole("combobox", { name: "Danh mục" });
  await category.click();
  const option = page.getByRole("option", { name: "Bánh kem" });
  await expect(option).toBeVisible();
  await option.click();

  await page.getByRole("textbox", { name: "Giá bán, đơn vị đồng" }).fill(product.price);
  await page.getByRole("textbox", { name: "Tồn kho" }).fill("10");

  const created = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_records/products",
  );
  await page.getByRole("button", { name: "Tạo sản phẩm" }).click();
  expect((await created).status()).toBe(201);
  await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);
}

test.use({ storageState: ADMIN_STATE });

test("delete one product from row menu (cancel then confirm) and bulk-delete two selected products", async ({ page }) => {
  await page.goto("/admin");

  for (const product of PRODUCTS) {
    await createProduct(page, product);
  }

  await page.goto("/admin/products?q=E2E-DEL");
  const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr")).toHaveCount(3);
  for (const product of PRODUCTS) {
    await expect(table.getByRole("cell", { name: product.name, exact: true })).toBeVisible();
  }

  // Cancel row-menu delete once: product stays and no DELETE request is sent.
  let deleteCalls = 0;
  page.on("request", (req) => {
    if (req.method() === "DELETE" && new URL(req.url()).pathname.startsWith("/admin/_records/products/")) {
      deleteCalls += 1;
    }
  });

  const first = PRODUCTS[0]!;
  await page.getByRole("button", { name: `Thao tác cho ${first.name}` }).click();
  await page.getByRole("menuitem", { name: "Xoá" }).click();
  const singleDialog = page.getByRole("dialog", { name: "Xoá sản phẩm?" });
  await expect(singleDialog).toBeVisible();
  await expect(singleDialog).toContainText(first.name);
  await singleDialog.getByRole("button", { name: "Huỷ" }).click();
  await expect(singleDialog).toBeHidden();
  expect(deleteCalls, "cancelling delete sends no DELETE request").toBe(0);
  await expect(table.getByRole("cell", { name: first.name, exact: true })).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(3);

  // Confirm row-menu delete: first product disappears, the other two stay.
  await page.getByRole("button", { name: `Thao tác cho ${first.name}` }).click();
  await page.getByRole("menuitem", { name: "Xoá" }).click();
  await expect(singleDialog).toBeVisible();
  const deletedOne = page.waitForResponse(
    (res) =>
      res.request().method() === "DELETE" && new URL(res.url()).pathname.startsWith("/admin/_records/products/"),
  );
  await singleDialog.getByRole("button", { name: "Xoá" }).click();
  expect((await deletedOne).status()).toBe(204);
  await expect(singleDialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Đã xoá sản phẩm" })).toBeVisible();
  await expect(table.getByRole("cell", { name: first.name, exact: true })).toHaveCount(0);
  await expect(table.locator("tbody tr")).toHaveCount(2);

  // Select the remaining two products and bulk-delete them.
  const second = PRODUCTS[1]!;
  const third = PRODUCTS[2]!;
  await table.getByRole("row", { name: new RegExp(second.name) }).getByRole("checkbox", { name: "Chọn hàng" }).check();
  await table.getByRole("row", { name: new RegExp(third.name) }).getByRole("checkbox", { name: "Chọn hàng" }).check();
  await expect(page.getByText("2 đã chọn")).toBeVisible();

  await page.getByRole("button", { name: "Xoá đã chọn" }).click();
  const bulkDialog = page.getByRole("dialog", { name: "Xoá 2 sản phẩm?" });
  await expect(bulkDialog).toBeVisible();

  const bulkDeleted = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_action/products/bulk_delete",
  );
  await bulkDialog.getByRole("button", { name: "Xoá" }).click();
  expect((await bulkDeleted).status()).toBe(200);
  await expect(bulkDialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Đã xoá 2 bản ghi" })).toBeVisible();
  await expect(table.getByRole("cell", { name: second.name, exact: true })).toHaveCount(0);
  await expect(table.getByRole("cell", { name: third.name, exact: true })).toHaveCount(0);
  await expect(table.getByText("Không có kết quả")).toBeVisible();
});

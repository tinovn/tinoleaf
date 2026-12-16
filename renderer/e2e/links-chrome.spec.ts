// Tinoleaf 0.2.4 e2e against Shop (Rust, or Go with E2E_SHOP=go):
// 1. Warehouse panel (/warehouse) applies its teal chrome_color to the sidebar in light and dark modes.
// 2. Product edit page shows the "Xem danh mục" header link action pointing to /admin/categories/{id}/edit.
// 3. Orders table row menu includes "Xem khách hàng" opening in a new tab (target="_blank").
// 4. Customer edit page omits "Đơn hàng của khách" (hidden_on_edit), while the customer view page shows it.
// 5. Product view page without tags (Croissant bơ, BN-0007) shows "Sản phẩm chưa có nhãn" and "Xem danh sách nhãn" -> /admin/tags.
import { expect, test, type Locator } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const ROW_MENU = /^Thao tác cho /;

async function backgroundOf(el: Locator): Promise<string> {
  return el.evaluate((node) => getComputedStyle(node).backgroundColor);
}

test("warehouse panel applies chrome_color to the sidebar in light and dark themes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  const sidebar = page.getByRole("complementary", { name: "Điều hướng" });
  await expect(sidebar).toBeVisible();

  const html = page.locator("html");
  if ((await html.getAttribute("data-theme")) === "dark") {
    await page.getByRole("button", { name: "Chuyển sang giao diện sáng" }).click();
    await expect(html).not.toHaveAttribute("data-theme", "dark");
  }
  const defaultLightBg = await backgroundOf(sidebar);

  await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  const defaultDarkBg = await backgroundOf(sidebar);

  await page.getByRole("button", { name: "Chuyển sang giao diện sáng" }).click();
  await expect(html).not.toHaveAttribute("data-theme", "dark");

  await page.goto("/warehouse");
  await expect(page.getByRole("navigation").first().getByRole("link", { name: /Đơn cần chuẩn bị/ })).toBeVisible();
  const warehouseSidebar = page.getByRole("complementary", { name: "Điều hướng" });
  await expect(warehouseSidebar).toBeVisible();

  try {
    await expect.poll(() => backgroundOf(warehouseSidebar)).toBe("rgb(19, 78, 74)");
    expect(await backgroundOf(warehouseSidebar)).not.toBe(defaultLightBg);

    await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect.poll(() => backgroundOf(warehouseSidebar)).toBe("rgb(11, 43, 41)");
    expect(await backgroundOf(warehouseSidebar)).not.toBe(defaultDarkBg);
  } finally {
    if ((await html.getAttribute("data-theme")) === "dark") {
      await page.getByRole("button", { name: "Chuyển sang giao diện sáng" }).click();
    }
  }
});

test("product edit page shows Xem danh mục link action to /admin/categories/{id}/edit", async ({ page }) => {
  await page.goto("/admin/products?q=BK-0142");
  const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.getByRole("row", { name: /Bánh kem dâu 20 cm/ })).toBeVisible();

  await page.getByRole("button", { name: "Thao tác cho Bánh kem dâu 20 cm" }).click();
  await page.getByRole("menuitem", { name: "Sửa", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);

  const categoryLink = page.getByRole("link", { name: "Xem danh mục", exact: true });
  await expect(categoryLink).toBeVisible();
  const href = await categoryLink.getAttribute("href");
  expect(href).toMatch(/^\/admin\/categories\/[^/]+\/edit$/);

  await categoryLink.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(href);
  await expect(page.getByRole("button", { name: "Lưu" })).toBeVisible();
});

test("orders table row menu has Xem khách hàng opening in a new tab", async ({ page }) => {
  await page.goto("/admin/orders");
  const firstRow = page.getByRole("main").locator("table tbody tr").first();
  await expect(firstRow).toBeVisible();

  await firstRow.getByRole("button", { name: ROW_MENU }).click();
  const customerLink = page.getByRole("menuitem", { name: /Xem khách hàng/ });
  await expect(customerLink).toBeVisible();
  await expect(customerLink).toHaveAttribute("target", "_blank");
  await expect(customerLink).toHaveAttribute("rel", "noopener noreferrer");
  expect(await customerLink.getAttribute("href")).toMatch(/^\/admin\/customers\/[^/]+$/);
});

test("customer edit page hides Đơn hàng của khách while view page displays it", async ({ page }) => {
  await page.goto("/admin/customers");
  const firstRow = page.getByRole("main").locator("table tbody tr").first();
  await expect(firstRow).toBeVisible();

  await firstRow.getByRole("button", { name: ROW_MENU }).click();
  await page.getByRole("menuitem", { name: "Sửa", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/customers\/[^/]+\/edit$/);
  await expect(page.getByRole("button", { name: "Lưu" })).toBeVisible();

  await expect(page.getByRole("heading", { name: "Đơn hàng của khách" })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Đơn hàng của khách" })).toHaveCount(0);

  const match = /\/admin\/customers\/([^/]+)\/edit$/.exec(new URL(page.url()).pathname);
  expect(match?.[1]).toBeTruthy();
  await page.goto(`/admin/customers/${match![1]}`);
  await expect(page.getByRole("heading", { name: "Hồ sơ khách hàng" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Đơn hàng của khách" })).toBeVisible();
});

test("product view page without tags shows empty-state title and Xem danh sách nhãn link", async ({ page }) => {
  // Croissant bơ (BN-0007, category 1) is seeded without tags in examples/shop/database/seeders/catalog.rs.
  await page.goto("/admin/products?q=BN-0007");
  const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.getByRole("row", { name: /Croissant bơ/ })).toBeVisible();

  await page.getByRole("button", { name: "Thao tác cho Croissant bơ" }).click();
  await page.getByRole("menuitem", { name: "Xem", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[^/]+$/);
  await expect(page.getByRole("heading", { name: "Thông tin sản phẩm" })).toBeVisible();

  await expect(page.getByText("Sản phẩm chưa có nhãn")).toBeVisible();
  const tagsLink = page.getByRole("link", { name: "Xem danh sách nhãn", exact: true });
  await expect(tagsLink).toBeVisible();
  await expect(tagsLink).toHaveAttribute("href", "/admin/tags");
});

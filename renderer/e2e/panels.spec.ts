// Two panels in one Shop: an administrator switches from /admin to the Bếp & Kho panel at /warehouse with the
// top bar's picker and keeps the session; kitchen staff open only /warehouse and see no picker.
import { expect, test } from "@playwright/test";
import { ADMIN_STATE, KITCHEN } from "./fixtures/login";

test.describe("an administrator", () => {
  test.use({ storageState: ADMIN_STATE });

  test("switches to the Bếp & Kho panel and back", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("button", { name: /Chuyển khu quản trị/ }).click();
    await page
      .getByRole("listbox", { name: "Chuyển khu quản trị" })
      .getByRole("option", { name: /Bếp & Kho/ })
      .click();
    await expect(page).toHaveURL(/\/warehouse$/);
    const nav = page.getByRole("navigation").first();
    await expect(nav.getByRole("link", { name: /Đơn cần chuẩn bị/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Tồn kho/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Khách hàng/ })).toHaveCount(0);

    await page.getByRole("button", { name: /Chuyển khu quản trị/ }).click();
    await page.getByRole("listbox", { name: "Chuyển khu quản trị" }).getByRole("option", { name: /Shop/ }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("navigation").first().getByRole("link", { name: /Khách hàng/ })).toBeVisible();
  });
});

test("kitchen staff open only the Bếp & Kho panel", async ({ page }) => {
  expect(KITCHEN.password.length, "SHOP_ADMIN_PASSWORD is set").toBeGreaterThanOrEqual(12);
  await page.goto("/warehouse/login");
  await page.getByLabel("Email").fill(KITCHEN.email);
  await page.getByLabel("Mật khẩu").fill(KITCHEN.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/\/warehouse$/);
  await expect(page.getByRole("button", { name: /^Tài khoản/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Chuyển khu quản trị/ })).toHaveCount(0);

  const refused = await page.request.get("/admin/_schema?page=", { headers: { accept: "application/json" } });
  expect(refused.status()).toBe(403);
});

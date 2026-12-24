// Table customizer Drawer ("Tùy chỉnh bảng", schema/v1 1.15) against the real Shop server
// (`E2E_SHOP=rust`, `go`, and `php`):
// - Opens `/admin/orders`, verifies `Ghi chú` starts hidden (`default_hidden`) and `Đơn` is pinned (`Cố định`).
// - Turns on `Ghi chú` and switches row density to `Gọn` (`compact`), waiting for `PUT /admin/_table-preferences/orders`.
// - Clears `localStorage` and reloads `/admin/orders` to prove preferences restore from the server database.
// - Reorders columns via keyboard in the drawer, then resets via "Đặt lại mặc định" (`DELETE /admin/_table-preferences/orders`).
// - Checks axe WCAG 2.2 AA and zero horizontal overflow at 1440 px (light) and 390 px (dark).
import { expect, test } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE, clickAccountTheme } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

test("customizes orders columns and density, persists across localStorage clear and reload, reorders, resets, and passes axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/orders");

  const table = page.getByRole("table", { name: "Danh sách đơn hàng" });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr").first()).toBeVisible();

  // `Ghi chú` starts hidden by default; `Đơn` is visible.
  await expect(table.getByRole("columnheader", { name: /Đơn/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /Ghi chú/ })).toHaveCount(0);

  await expectNoSideScroll(page, "đơn hàng 1440px");

  // Open "Tùy chỉnh bảng" drawer.
  await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
  const dialog = page.getByRole("dialog", { name: "Tùy chỉnh bảng" });
  await expect(dialog).toBeVisible();

  // First column `Đơn` is pinned and its switch is disabled.
  const codeSwitch = dialog.getByRole("switch", { name: "Hiển thị cột Đơn" });
  await expect(codeSwitch).toBeDisabled();
  await expect(dialog.getByText("Cố định", { exact: true })).toBeVisible();

  await expectNoViolations(page, "tuỳ chỉnh bảng 1440 sáng");

  // Enable `Ghi chú` and switch density to `Gọn`, waiting for debounced PUT 200.
  const savePut = page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      new URL(res.url()).pathname === "/admin/_table-preferences/orders",
  );
  await dialog.getByRole("switch", { name: "Hiển thị cột Ghi chú" }).click();
  await dialog.getByRole("tab", { name: "Gọn" }).click();
  const putRes = await savePut;
  expect(putRes.status()).toBe(200);

  // Close drawer and verify `Ghi chú` column is visible in the table.
  await dialog.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(dialog).toBeHidden();
  await expect(table.getByRole("columnheader", { name: /Ghi chú/ })).toBeVisible();

  // Clear localStorage completely and reload to prove persistence comes from the server database.
  await page.evaluate(() => window.localStorage.clear());
  const reloadPref = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      new URL(res.url()).pathname === "/admin/_table-preferences/orders",
  );
  await page.reload();
  expect((await reloadPref).status()).toBe(200);

  const reloadedTable = page.getByRole("table", { name: "Danh sách đơn hàng" });
  await expect(reloadedTable).toBeVisible();
  await expect(reloadedTable.getByRole("columnheader", { name: /Ghi chú/ })).toBeVisible();

  // Reopen drawer: verify `Gọn` is selected and `Ghi chú` is checked.
  await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
  const reopened = page.getByRole("dialog", { name: "Tùy chỉnh bảng" });
  await expect(reopened).toBeVisible();
  await expect(reopened.getByRole("tab", { name: "Gọn" })).toHaveAttribute("aria-selected", "true");
  await expect(reopened.getByRole("switch", { name: "Hiển thị cột Ghi chú" })).toHaveAttribute("aria-checked", "true");

  // Keyboard reorder: move `Tổng` up one slot and wait for PUT 200.
  const reorderPut = page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      new URL(res.url()).pathname === "/admin/_table-preferences/orders",
  );
  const totalHandle = reopened.getByRole("button", { name: /Tổng/ });
  await totalHandle.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Space");
  expect((await reorderPut).status()).toBe(200);

  // Reset to default via DELETE 204 so the table returns to its clean default state.
  const resetDel = page.waitForResponse(
    (res) =>
      res.request().method() === "DELETE" &&
      new URL(res.url()).pathname === "/admin/_table-preferences/orders",
  );
  await reopened.getByRole("button", { name: "Đặt lại mặc định" }).click();
  expect((await resetDel).status()).toBe(204);
  await expect(reopened.getByRole("tab", { name: "Thoáng" })).toHaveAttribute("aria-selected", "true");
  await expect(reloadedTable.getByRole("columnheader", { name: /Ghi chú/ })).toHaveCount(0);
  await reopened.getByRole("button", { name: "Đóng", exact: true }).last().click();

  // 390 px mobile dark mode check: zero horizontal overflow on page and with drawer open.
  await clickAccountTheme(page, "Chuyển sang giao diện tối");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSideScroll(page, "đơn hàng 390px tối");
  await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
  await expect(page.getByRole("dialog", { name: "Tùy chỉnh bảng" })).toBeVisible();
  await expectNoSideScroll(page, "tuỳ chỉnh bảng 390px tối");
  await expectNoViolations(page, "tuỳ chỉnh bảng 390 tối");
});

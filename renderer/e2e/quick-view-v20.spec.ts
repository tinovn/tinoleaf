import { expect, test } from "@playwright/test";
import { ADMIN, signIn } from "./fixtures/login";

test.describe("quick-view drawer v1.20 on /admin/customers", () => {
  test("row button, masked table vs unmasked infolist, Next/Prev, Back, Space, reload, and upgrade-vip action", async ({
    page,
  }) => {
    await page.goto("/admin/login");
    await signIn(page, ADMIN);

    await page.goto("/admin/customers");
    const table = page.getByRole("table", { name: "Danh sách khách hàng" });
    await expect(table).toBeVisible();

    // Table keeps phone masked (090***... / 0xx***...) while exposing the Quick View button on rows.
    const quickButtons = table.getByRole("button", { name: /^Xem nhanh:/ });
    await expect(quickButtons.first()).toBeVisible();
    const firstRow = table.locator("tbody tr").first();
    const firstRowText = await firstRow.innerText();
    expect(firstRowText).toMatch(/\d{3}\*{3}\d{4}/);

    // 1. Click first row's Quick View button -> URL gets ?preview=<id>, drawer opens with full phone,
    //    and the active row is highlighted via aria-current="true".
    await quickButtons.first().click();
    await expect(page).toHaveURL(/\/admin\/customers\?preview=\d+/);
    const firstUrl = page.url();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(firstRow).toHaveAttribute("aria-current", "true");
    // Unmasked 10-digit Vietnamese phone visible in drawer.
    await expect(drawer).toContainText(/0\d{9}/);
    await expect(drawer.getByRole("button", { name: "Bản ghi trước" })).toBeDisabled();

    // 2. Click Next -> content switches to 2nd customer, URL updates via replaceState.
    await drawer.getByRole("button", { name: "Bản ghi tiếp theo" }).click();
    await expect(page).not.toHaveURL(firstUrl);
    await expect(page).toHaveURL(/\/admin\/customers\?preview=\d+/);
    await expect(drawer.getByRole("button", { name: "Bản ghi trước" })).toBeEnabled();

    // 3. Single browser Back closes the drawer completely and returns to /admin/customers.
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/customers$/);
    await expect(drawer).toBeHidden();

    // 4. Focus a row directly via keyboard and press Space -> opens quick view without scrolling page.
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await firstRow.focus();
    await page.keyboard.press("Space");
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/customers\?preview=\d+/);
    const scrollAfter = await page.evaluate(() => window.scrollY);
    expect(scrollAfter).toBe(scrollBefore);

    // 5. Reloading with ?preview=<id> restores both the list table and the open drawer.
    const previewUrl = page.url();
    await page.reload();
    await expect(page).toHaveURL(previewUrl);
    await expect(table).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(/0\d{9}/);

    // 6. Close drawer, filter to "Thường" (regular) customers, open first regular customer,
    //    and run "Nâng hạng Thân thiết" right inside the drawer!
    await drawer.getByRole("button", { name: "Đóng" }).first().click();
    await expect(drawer).toBeHidden();

    await page.getByRole("button", { name: "Thường", exact: true }).click();
    await expect(page).toHaveURL(/regular/);
    await expect(table.locator("tbody tr").first()).toContainText("Thường");
    const regularName = ((await table.locator("tbody tr").first().locator("td").nth(1).innerText()).split("\n")[0] ?? "").trim();

    await table.getByRole("button", { name: /^Xem nhanh:/ }).first().click();
    const customerDrawer = page.getByRole("dialog", { name: regularName });
    await expect(customerDrawer).toBeVisible();
    const upgradeBtn = customerDrawer.getByRole("button", { name: "Nâng hạng Thân thiết" });
    await expect(upgradeBtn).toBeVisible();
    await upgradeBtn.click();

    const confirmDialog = page.getByRole("dialog", { name: "Nâng hạng khách hàng?" });
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Nâng hạng Thân thiết" }).click();
    await expect(confirmDialog).toBeHidden();

    // Both the drawer updates to "Thân thiết" (and stays open even though the "Thường" filter removed the row),
    // and clearing the filter shows the upgraded customer with "Thân thiết" badge on the table!
    await expect(customerDrawer).toContainText("Thân thiết");
    await expect(upgradeBtn).toBeHidden();
    await customerDrawer.getByRole("button", { name: "Đóng" }).first().click();
    await expect(customerDrawer).toBeHidden();

    // Table already refreshed and no longer shows the upgraded customer under "Thường".
    await expect(table.locator("tbody tr", { hasText: regularName })).toHaveCount(0);

    // Switching the tier chip to "Thân thiết" finds the upgraded customer with "Thân thiết" badge.
    await page.getByRole("button", { name: "Thân thiết", exact: true }).click();
    await expect(page).toHaveURL(/vip/);
    await page.getByRole("searchbox").fill(regularName);
    const upgradedRow = table.locator("tbody tr", { hasText: regularName }).first();
    await expect(upgradedRow).toContainText("Thân thiết");
  });
});

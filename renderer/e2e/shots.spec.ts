// Screenshots for the lead's visual review against the design (no baseline, nothing compared here). Skipped
// unless SHOTS_DIR is set (relative to renderer/):
//   ~/bin/rtest env CI=1 E2E_PORT=3600 SHOTS_DIR=e2e-shots bash scripts/e2e.sh shots </dev/null
// Each screen at 1440 in the light theme and at 390 in the dark theme.
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, signIn } from "./fixtures/login";

const dir = process.env.SHOTS_DIR;
test.skip(!dir, "only when SHOTS_DIR is set");

const MODES = [
  { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
  { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
] as const;

async function shoot(page: Page, name: string) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true, animations: "disabled" });
}

for (const mode of MODES) {
  test(`screens ${mode.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: mode.width, height: mode.height },
      deviceScaleFactor: mode.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((theme) => window.localStorage.setItem("tinoleaf.theme", theme), mode.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await shoot(page, `dang-nhap-${mode.name}`);
    await page.goto("/admin/forgot-password");
    await shoot(page, `quen-mat-khau-${mode.name}`);
    await page.goto(`/admin/reset-password?token=${"a".repeat(43)}&email=admin%40example.com`);
    await shoot(page, `dat-lai-mat-khau-${mode.name}`);
    await page.goto("/admin/login");
    await signIn(page, ADMIN);
    await shoot(page, `tong-quan-${mode.name}`);
    await page.goto("/admin/products");
    await shoot(page, `danh-sach-${mode.name}`);
    await page.getByRole("button", { name: /^Sửa Giá bán:/ }).first().click();
    await expect(page.getByRole("dialog", { name: /^Sửa Giá bán:/ })).toBeVisible();
    await shoot(page, `sua-trong-o-${mode.name}`);
    await page.keyboard.press("Escape");
    const rows = await page.request.get("/admin/_rows/products?q=banh+kem+dau", { headers: { Accept: "application/json" } });
    const key = String(((await rows.json()) as { data: { _key: string | number }[] }).data[0]?._key);
    await page.goto(`/admin/products/${key}/edit`);
    await shoot(page, `sua-${mode.name}`);
    await page.goto("/admin/shift-ops");
    await shoot(page, `trang-tuy-bien-${mode.name}`);
    await page.goto("/admin/orders");
    await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
    await shoot(page, `loi-tat-don-hang-${mode.name}`);
    await page.goto("/admin/orders?per_page=10");
    const summaryBar = page.getByTestId("selection-summary-bar");
    const pager = page.getByRole("navigation", { name: "Phân trang" });
    await expect(summaryBar).toBeVisible();
    await pager.scrollIntoViewIfNeeded();
    await shoot(page, `thanh-tong-don-hang-${mode.name}`);
    if (mode.width < 768) {
      await page.setViewportSize({ width: 1024, height: mode.height });
    }
    const orderChecks = page.getByRole("table", { name: "Danh sách đơn hàng" }).locator("tbody").getByRole("checkbox");
    await orderChecks.nth(0).click();
    await orderChecks.nth(1).click();
    if (mode.width < 768) {
      await page.setViewportSize({ width: mode.width, height: mode.height });
    }
    await expect(summaryBar).toHaveAttribute("data-summary-mode", "selected");
    await pager.scrollIntoViewIfNeeded();
    await shoot(page, `thanh-tong-da-chon-${mode.name}`);
    await page.goto("/admin/orders");
    await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tuỳ chỉnh bảng" })).toBeVisible();
    await page.getByRole("button", { name: "Tuỳ chỉnh bảng" }).click();
    await expect(page.getByRole("dialog", { name: "Tuỳ chỉnh bảng" })).toBeVisible();
    await shoot(page, `tuy-chinh-bang-${mode.name}`);
    const sampleRules = encodeURIComponent(
      JSON.stringify({
        match: "all",
        rules: [
          { field: "total", op: "gte", value: 200000 },
          { field: "status", op: "eq", value: "new" },
        ],
      }),
    );
    await page.goto(`/admin/orders?rules=${sampleRules}`);
    await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
    await page.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" }).selectOption("7d");
    await shoot(page, `loc-don-hang-${mode.name}`);
    await page.getByRole("button", { name: "Bộ lọc 2" }).click();
    await expect(page.getByRole("dialog", { name: "Bộ lọc" })).toBeVisible();
    await shoot(page, `loc-nang-cao-${mode.name}`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "+ Lưu lối tắt" }).click();
    const saveDialog = page.getByRole("dialog", { name: "Lưu lối tắt" });
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByLabel("Tên lối tắt").fill("Đơn chờ trên 200k");
    await shoot(page, `luu-loi-tat-${mode.name}`);
    if (mode.name === "1440-sang") {
      await page.keyboard.press("Escape");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.setViewportSize({ width: 1280, height: 800 });
      await shoot(page, "loc-don-hang-1280-sang");
      await page.goto("/admin/orders");
      await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
      await shoot(page, "loi-tat-don-hang-1280-sang");
    }
    await context.close();
  });
}

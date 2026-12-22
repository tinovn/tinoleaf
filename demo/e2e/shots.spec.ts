// Visual review screenshot suite for `@tinoleaf/demo` across 1920, 1440, and 390 viewports in light and dark themes.
// Skipped during normal `pnpm -C demo e2e` unless `SHOTS_DIR` is set (relative to `demo/`).
import { expect, test, type Page } from "@playwright/test";

const dir = process.env.SHOTS_DIR;
test.skip(!dir, "only when SHOTS_DIR is set");

const MODES = [
  { name: "1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
  { name: "1920-toi", width: 1920, height: 1080, scale: 1, theme: "dark" },
  { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
  { name: "1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
  { name: "390-sang", width: 390, height: 844, scale: 2, theme: "light" },
  { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
] as const;

async function shoot(page: Page, name: string, fullPage = true) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${dir}/${name}.png`,
    fullPage,
    animations: "disabled",
  });
}

for (const mode of MODES) {
  test(`demo screens ${mode.name}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: mode.width, height: mode.height },
      deviceScaleFactor: mode.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((theme) => {
      window.localStorage.setItem("tinoleaf.theme", theme);
    }, mode.theme);
    const page = await context.newPage();

    // 1. /demo hub page
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shoot(page, `chon-nganh-${mode.name}`);

    // 2. Tổng quan (phong-kham)
    await page.goto("/demo/phong-kham");
    await expect(page.getByRole("heading", { name: "Tổng quan phòng khám" })).toBeVisible();
    await expect(page.getByText("Lịch hẹn hôm nay")).toBeVisible();
    await shoot(page, `tong-quan-${mode.name}`);

    // 3. Ngăn đổi ngành và màu
    await page.getByRole("button", { name: "Đổi ngành, đổi màu" }).click();
    await expect(page.getByRole("dialog", { name: "Đổi ngành, đổi màu" })).toBeVisible();
    await shoot(page, `ngan-doi-nganh-mau-${mode.name}`, false);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Đổi ngành, đổi màu" })).toBeHidden();

    // 4. Danh sách (Lịch hẹn)
    await page.goto("/demo/phong-kham/lich-hen");
    await expect(page.getByRole("heading", { name: "Lịch hẹn" })).toBeVisible();
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await shoot(page, `danh-sach-${mode.name}`);

    // 5. Trang xem (Lịch hẹn #1)
    await page.goto("/demo/phong-kham/lich-hen/1");
    await expect(page.getByText("Thông tin buổi khám")).toBeVisible();
    await shoot(page, `trang-xem-${mode.name}`);

    // 6. Biểu mẫu (Lịch hẹn #1 edit)
    await page.goto("/demo/phong-kham/lich-hen/1/edit");
    await expect(page.getByRole("tab", { name: /Tiếp nhận và chi phí/ })).toBeVisible();
    await shoot(page, `bieu-mau-${mode.name}`);

    // Extra reference shots at 1440 for ImageEntry/relations, custom page, and kinh-doanh
    if (mode.name === "1440-sang" || mode.name === "1440-toi") {
      await page.goto("/demo/phong-kham/bac-si/1");
      await expect(page.getByText("Ảnh chân dung")).toBeVisible();
      await shoot(page, `trang-xem-bac-si-${mode.name}`);

      await page.goto("/demo/phong-kham/le-tan-hom-nay");
      await expect(page.getByRole("heading", { name: "Lễ tân hôm nay" })).toBeVisible();
      await shoot(page, `trang-tuy-bien-phong-kham-${mode.name}`);

      await page.goto("/demo/kinh-doanh");
      await expect(page.getByRole("heading", { name: "Tổng quan kinh doanh và công nợ" })).toBeVisible();
      await expect(page.getByText("Công nợ quá hạn cần thu")).toBeVisible();
      await shoot(page, `kinh-doanh-tong-quan-${mode.name}`);

      await page.goto("/demo/kinh-doanh/cong-no");
      await expect(page.getByRole("heading", { name: "Công nợ" })).toBeVisible();
      await expect(page.locator("tbody tr").first()).toBeVisible();
      await shoot(page, `kinh-doanh-danh-sach-${mode.name}`);

      if (mode.name === "1440-sang") {
        // Quick-view drawer open on Lịch hẹn (`?preview=1`)
        await page.goto("/demo/phong-kham/lich-hen?preview=1");
        await expect(page.getByText("Tóm tắt lịch hẹn")).toBeVisible();
        await shoot(page, "xem-nhanh-lich-hen-1440-sang", false);

        // Tablet 820 px `/demo` 2-column grid
        await page.setViewportSize({ width: 820, height: 1080 });
        await page.goto("/demo");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await shoot(page, "chon-nganh-820-sang");
      }
    }

    await context.close();
  });
}

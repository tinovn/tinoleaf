// Compact topbar, working-store context picker, and custom sign-in hero against the real Shop server
// (Rust, or Go with E2E_SHOP=go):
// 1. /admin/login at 1440 renders the custom login_hero SVG image and copy inside AuthHero.
// 2. /admin at 1440 omits the topbar language segmented control and standalone theme button, while AccountMenu shows both.
// 3. Switching "Cửa hàng làm việc" updates the topbar picker button title and persists across reload.
// 4. /admin at 390 shows both theme and language controls inside AccountMenu without horizontal scroll.
import { expect, test, type BrowserContext } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN, signIn } from "./fixtures/login";

test("sign-in page at 1440 renders the custom login_hero image and copy", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/login");
  await expect(page.getByRole("heading", { level: 1, name: "Đăng nhập Shop" })).toBeVisible();

  const hero = page.getByRole("complementary", { name: "Không gian cửa hàng" });
  await expect(hero).toBeVisible();
  await expect(hero.getByRole("heading", { level: 2, name: "Quản lý đơn hàng và hàng hoá tại một nơi." })).toBeVisible();
  await expect(hero).toContainText("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.");

  const heroImage = hero.locator("img");
  await expect(heroImage).toHaveAttribute("src", "/login-hero.svg");
  await expect(heroImage).toHaveAttribute("alt", "");
  await expect(heroImage).toHaveAttribute("aria-hidden", "true");
  await expect
    .poll(() => heroImage.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
});

test.describe.serial("compact topbar and working-store picker", () => {
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport });
    const page = await context.newPage();
    try {
      await signIn(page, ADMIN);
    } finally {
      await page.close();
    }
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("at 1440 omits topbar language/theme controls, places them in AccountMenu, switches working store, and at 390 keeps both in AccountMenu", async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/admin");
      await expect(page.getByRole("main").getByText("Doanh thu tháng", { exact: true })).toBeVisible();

      // At 1440 the compact topbar has no segmented language control and no standalone theme button.
      await expect(page.getByRole("tablist", { name: "Ngôn ngữ" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Chuyển sang giao diện tối" })).toHaveCount(0);

      // Account menu at 1440 exposes both theme switch and language radio items.
      await page.getByRole("button", { name: /^Tài khoản/ }).click();
      const desktopMenu = page.getByRole("menu", { name: "Tài khoản" });
      await expect(desktopMenu).toBeVisible();
      await expect(desktopMenu.getByRole("menuitem", { name: "Chuyển sang giao diện tối" })).toBeVisible();
      await expect(desktopMenu.getByRole("menuitemradio", { name: "Tiếng Việt" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(desktopMenu.getByRole("menuitemradio", { name: "English" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      await expectNoViolations(page, "menu tài khoản gọn 1440px");
      await page.keyboard.press("Escape");
      await expect(desktopMenu).toBeHidden();

      // Working-store picker updates its button title on selection and persists across reload.
      const storePicker = page.getByRole("button", { name: /^Cửa hàng làm việc:/ });
      await expect(storePicker).toBeVisible();
      await expect(storePicker).toContainText("Tất cả cửa hàng");

      await storePicker.click();
      const listbox = page.getByRole("listbox", { name: "Cửa hàng làm việc" });
      await expect(listbox).toBeVisible();
      const putStore = page.waitForResponse(
        (res) => res.request().method() === "PUT" && new URL(res.url()).pathname === "/shop/working-store",
      );
      await listbox.getByRole("option", { name: /Cửa hàng Quận 1/ }).click();
      expect((await putStore).status()).toBe(204);
      await expect(storePicker).toContainText("Cửa hàng Quận 1");

      await page.reload();
      await expect(storePicker).toContainText("Cửa hàng Quận 1");

      // Switch back to "Tất cả cửa hàng" (`value: null`).
      await storePicker.click();
      const resetStore = page.waitForResponse(
        (res) => res.request().method() === "PUT" && new URL(res.url()).pathname === "/shop/working-store",
      );
      await page.getByRole("listbox", { name: "Cửa hàng làm việc" }).getByRole("option", { name: "Tất cả cửa hàng" }).click();
      expect((await resetStore).status()).toBe(204);
      await expect(storePicker).toContainText("Tất cả cửa hàng");

      // At 390 AccountMenu shows both light/dark and language controls without side scroll.
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoSideScroll(page, "thanh trên gọn 390px");
      await page.getByRole("button", { name: /^Tài khoản/ }).click();
      const mobileMenu = page.getByRole("menu", { name: "Tài khoản" });
      await expect(mobileMenu).toBeVisible();
      await expect(mobileMenu.getByRole("menuitem", { name: "Chuyển sang giao diện tối" })).toBeVisible();
      await expect(mobileMenu.getByRole("menuitemradio", { name: "Tiếng Việt" })).toBeVisible();
      await expect(mobileMenu.getByRole("menuitemradio", { name: "English" })).toBeVisible();
      await expectNoSideScroll(page, "menu tài khoản mở 390px");
      await expectNoViolations(page, "menu tài khoản 390px");
    } finally {
      await page.close();
    }
  });
});

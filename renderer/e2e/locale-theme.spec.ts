// Language switching, dark-theme persistence, narrow-screen drawer navigation without side scroll,
// sign-in page axe (WCAG 2.2 AA) at 1440 and 390 in light and dark themes, and sign-out against Shop.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN, clickAccountTheme, signIn, signOut } from "./fixtures/login";

const JSON_ACCEPT = { Accept: "application/json" };

async function markDocument(page: Page, token: number) {
  await page.evaluate((value) => {
    (window as { __e2eDoc?: number }).__e2eDoc = value;
  }, token);
}

async function expectSameDocument(page: Page, token: number) {
  const current = await page.evaluate(() => (window as { __e2eDoc?: number }).__e2eDoc);
  expect(current, "page switched language without a reload").toBe(token);
}

test("sign-in page language switch updates texts without reload and switches back", async ({ page }) => {
  await page.goto("/admin/login");
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
  await markDocument(page, 1);

  await page.getByRole("tablist", { name: "Ngôn ngữ" }).getByRole("tab", { name: "English" }).click();
  await expectSameDocument(page, 1);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Shop" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  await page.getByRole("tablist", { name: "Language" }).getByRole("tab", { name: "Tiếng Việt" }).click();
  await expectSameDocument(page, 1);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
});

test("sign-in page passes axe in light and dark themes at 1440 and 390", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/login");
  await expect(page.getByRole("heading", { level: 1, name: "Đăng nhập Shop" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "đăng nhập 1440 sáng");

  await page.getByRole("button", { name: "Đổi giao diện sáng / tối" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "đăng nhập 1440 tối");

  await page.getByRole("button", { name: "Đổi giao diện sáng / tối" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");

  await page.mouse.move(0, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { level: 1, name: "Đăng nhập Shop" })).toBeVisible();
  await expectNoSideScroll(page, "đăng nhập 390px");
  await expectNoViolations(page, "đăng nhập 390 sáng");

  await page.getByRole("button", { name: "Đổi giao diện sáng / tối" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "đăng nhập 390 tối");
  // The pointer still rests on the theme button at the right edge: its tooltip is showing.
  await page.getByRole("button", { name: "Đổi giao diện sáng / tối" }).hover();
  await expectNoSideScroll(page, "đăng nhập 390px, tooltip nút sáng/tối đang hiện");
});

test.describe.serial("signed-in locale, theme, narrow screen, and sign-out", () => {
  // Its own login, shared by the tests of this group: the last one signs out, which would end the session of
  // signed-in.setup.ts for the specs after it.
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

  test("switching to English from the account menu updates texts and money without reload, survives reload, and switches back", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin/products?q=BK-0142");
      const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
      await expect(table).not.toHaveAttribute("aria-busy", "true");
      await expect(table.getByRole("row", { name: /Bánh kem dâu 20 cm/ })).toContainText("390.000");

      await markDocument(page, 2);
      await page.getByRole("button", { name: /^Tài khoản/ }).click();
      await page.getByRole("menuitemradio", { name: "English" }).click();
      await expectSameDocument(page, 2);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");

      await expect(page.getByRole("row", { name: /Bánh kem dâu 20 cm/ })).toContainText("₫390,000");
      await page.getByRole("button", { name: /^Account/ }).click();
      await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
      await page.keyboard.press("Escape");

      // Edit page (read-only) shows the English Save button without reload, and survives reload.
      await page.getByRole("button", { name: "Actions for Bánh kem dâu 20 cm" }).click();
      await page.getByRole("menuitem", { name: "Edit" }).click();
      await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);
      await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
      await expectSameDocument(page, 2);

      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.getByRole("button", { name: "Save" })).toBeVisible();

      // Switch back to Vietnamese from the account menu.
      await markDocument(page, 3);
      await page.getByRole("button", { name: /^Account/ }).click();
      await page.getByRole("menuitemradio", { name: "Tiếng Việt" }).click();
      await expectSameDocument(page, 3);
      await expect(page.locator("html")).toHaveAttribute("lang", "vi");
      await expect(page.getByRole("button", { name: "Lưu" })).toBeVisible();
      await page.getByRole("button", { name: /^Tài khoản/ }).click();
      await expect(page.getByRole("menuitem", { name: "Đăng xuất" })).toBeVisible();
    } finally {
      await page.close();
    }
  });

  test("dark theme survives a reload", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin");
      await expect(page.getByRole("main").getByText("Doanh thu tháng", { exact: true })).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");

      await clickAccountTheme(page, "Chuyển sang giao diện tối");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.getByRole("button", { name: /^Tài khoản/ }).click();
      await expect(page.getByRole("menuitem", { name: "Chuyển sang giao diện sáng" })).toBeVisible();

      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

      // Restore light theme for subsequent tests in this context.
      await clickAccountTheme(page, "Chuyển sang giao diện sáng");
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
    } finally {
      await page.close();
    }
  });

  test("narrow 390x844 screen opens the side drawer, navigates its links, and never scrolls sideways", async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/admin");
      await expect(page.getByRole("main").getByText("Doanh thu tháng", { exact: true })).toBeVisible();
      await expect(page.getByRole("table", { name: "Đơn mới nhất" })).not.toHaveAttribute("aria-busy", "true");
      await expectNoSideScroll(page, "tổng quan 390px");

      const menuButton = page.getByRole("button", { name: "Mở menu" });
      await expect(menuButton).toBeVisible();
      await menuButton.click();
      await expect(menuButton).toHaveAttribute("aria-expanded", "true");
      await expectNoSideScroll(page, "ngăn kéo mở 390px");

      const nav = page.getByRole("navigation", { name: "Menu chính" });
      await nav.getByRole("link", { name: "Sản phẩm" }).click();
      await expect(page).toHaveURL(/\/admin\/products$/);
      await expect(menuButton).toHaveAttribute("aria-expanded", "false");
      const productsTable = page.getByRole("table", { name: "Danh sách sản phẩm" });
      await expect(productsTable).not.toHaveAttribute("aria-busy", "true");
      await expect(productsTable.locator("tbody tr").first()).toBeVisible();
      await expectNoSideScroll(page, "danh sách sản phẩm 390px");

      await menuButton.click();
      await expect(menuButton).toHaveAttribute("aria-expanded", "true");
      await nav.getByRole("link", { name: "Cài đặt" }).click();
      await expect(page).toHaveURL(/\/admin\/categories$/);
      await expect(menuButton).toHaveAttribute("aria-expanded", "false");
      const clusterSelect = page
        .getByRole("navigation", { name: "Cài đặt" })
        .getByRole("combobox", { name: "Mục trong Cài đặt" });
      await expect(clusterSelect).toBeVisible();
      await expect(clusterSelect).toHaveValue("categories");
      await clusterSelect.selectOption("staff");
      await expect(page).toHaveURL(/\/admin\/staff$/);
      await clusterSelect.selectOption("categories");
      await expect(page).toHaveURL(/\/admin\/categories$/);
      const categoriesTable = page.getByRole("table", { name: "Danh sách danh mục" });
      await expect(categoriesTable).not.toHaveAttribute("aria-busy", "true");
      await expect(categoriesTable.locator("tbody tr").first()).toBeVisible();
      await expectNoSideScroll(page, "danh sách danh mục 390px");

      // Below 768 px Topbar.locale moves the language switch into the account menu.
      await page.getByRole("button", { name: /^Tài khoản/ }).click();
      await page.getByRole("menuitemradio", { name: "English" }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await page.getByRole("button", { name: /^Account/ }).click();
      await page.getByRole("menuitemradio", { name: "Tiếng Việt" }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "vi");
    } finally {
      await page.close();
    }
  });

  test("signing out from the account menu returns to sign-in and invalidates /admin/_me", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin");
      await expect(page.getByRole("button", { name: /^Tài khoản/ })).toBeVisible();
      await signOut(page);
      await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();

      const me = await page.request.get("/admin/_me", { headers: JSON_ACCEPT });
      expect(me.status()).toBe(401);
    } finally {
      await page.close();
    }
  });
});

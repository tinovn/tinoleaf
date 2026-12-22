// End-to-end verification of panel appearance (schema/v1 1.18) across Rust, Go, and PHP Shop servers:
// 1. Default panel loads without requesting any of the 3 optional woff2 fonts.
// 2. Signed-in admin opens "Giao diện" from the account menu, switches palette (ocean) + font (nunito) + corners (soft),
//    sees immediate visual updates without reload, and passes axe + zero side-scroll at 390 px.
// 3. Reloading preserves choices via `tinoleaf.appearance.admin`.
// 4. Switching to `/warehouse` leaves warehouse untouched (no user_choice, keeps teal chrome and Inter/round).
// 5. Signing out reverts `/admin/login` to panel defaults; signing back in restores user choices; "Về mặc định" resets.
// 6. Zero CSP or console errors throughout.
import { expect, test } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_2, signIn, signOut } from "./fixtures/login";

test("panel appearance: lazy fonts, live switching, reload persistence, warehouse isolation, auth reset, and zero CSP errors", async ({
  browser,
}, testInfo) => {
  const { baseURL, locale, timezoneId } = testInfo.project.use;
  const context = await browser.newContext({
    baseURL,
    locale,
    timezoneId,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const requestedFonts: string[] = [];
  const fontResponses = new Map<string, { status: number; contentType: string }>();

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes(".woff2")) requestedFonts.push(url);
  });
  page.on("response", (res) => {
    const url = res.url();
    if (url.includes(".woff2")) {
      fontResponses.set(url, { status: res.status(), contentType: res.headers()["content-type"] ?? "" });
    }
  });

  try {
    await signIn(page, ADMIN_2);
    await page.goto("/admin/orders");
    await expect(page.getByRole("table", { name: "Danh sách đơn hàng" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    // 1. Default panel never requests the 3 optional fonts.
    const optionalFonts = requestedFonts.filter((u) =>
      /nunito|ibm-plex-sans|source-sans-3/i.test(u),
    );
    expect(optionalFonts, `default panel requested optional fonts: ${optionalFonts.join(", ")}`).toEqual([]);

    // 2. Open "Giao diện" from account menu and switch palette + font + corners live (no reload).
    await page.getByRole("button", { name: /^Tài khoản/ }).click();
    await page.getByRole("menuitem", { name: "Giao diện", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Giao diện" });
    await expect(drawer).toBeVisible();

    await drawer.getByRole("radio", { name: "Xanh biển" }).click();
    await drawer.getByRole("radio", { name: /Nunito/ }).click();
    await drawer.getByRole("tab", { name: "Gọn" }).click();

    await expect(page.locator("html")).toHaveAttribute("data-font", "nunito");
    await expect(page.locator("html")).toHaveAttribute("data-corner", "soft");

    const oceanChrome = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--color-frame-bg").trim(),
    );
    expect(oceanChrome.toLowerCase()).toBe("#0f2a6e");

    // Verify the Nunito font file was served with HTTP 200 and font/woff2 under CSP.
    await expect
      .poll(() =>
        [...fontResponses.entries()].find(([url]) => /nunito/i.test(url))?.[1],
      )
      .toMatchObject({ status: 200, contentType: expect.stringContaining("font/woff2") });

    // Accessibility + no label truncation (scrollWidth <= clientWidth) at 1440 & 390 in both vi & en.
    const assertNoTruncatedLabels = async (label: string) => {
      const clipped = await drawer.evaluate((el) => {
        const out: string[] = [];
        for (const node of el.querySelectorAll<HTMLElement>('[role="radio"] span')) {
          if (node.children.length > 0) continue;
          if (node.scrollWidth > node.clientWidth + 1) {
            out.push(`${node.textContent?.trim() ?? ""} (${node.scrollWidth}>${node.clientWidth})`);
          }
        }
        return out;
      });
      expect(clipped, `${label}: truncated labels: ${clipped.join(", ")}`).toEqual([]);
    };

    await expectNoViolations(page, "appearance drawer 1440");
    await assertNoTruncatedLabels("appearance drawer 1440 vi");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoSideScroll(page, "appearance drawer 390");
    await assertNoTruncatedLabels("appearance drawer 390 vi");

    // Switch to English and check no label truncation at 1440 and 390.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /^Tài khoản/ }).click();
    await page.getByRole("menuitemradio", { name: "English" }).click();
    await page.getByRole("button", { name: /^Account/ }).click();
    await page.getByRole("menuitem", { name: "Appearance", exact: true }).click();
    const enDrawer = page.getByRole("dialog", { name: "Appearance" });
    await expect(enDrawer).toBeVisible();
    const assertNoTruncatedEn = async (label: string) => {
      const clipped = await enDrawer.evaluate((el) => {
        const out: string[] = [];
        for (const node of el.querySelectorAll<HTMLElement>('[role="radio"] span')) {
          if (node.children.length > 0) continue;
          if (node.scrollWidth > node.clientWidth + 1) {
            out.push(`${node.textContent?.trim() ?? ""} (${node.scrollWidth}>${node.clientWidth})`);
          }
        }
        return out;
      });
      expect(clipped, `${label}: truncated labels: ${clipped.join(", ")}`).toEqual([]);
    };
    await assertNoTruncatedEn("appearance drawer 1440 en");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoSideScroll(page, "appearance drawer 390 en");
    await assertNoTruncatedEn("appearance drawer 390 en");
    await page.keyboard.press("Escape");
    await expect(enDrawer).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /^Account/ }).click();
    await page.getByRole("menuitemradio", { name: "Tiếng Việt" }).click();

    // 3. Reloading `/admin/orders` preserves palette + font + corners.
    await page.reload();
    await expect(page.getByRole("table", { name: "Danh sách đơn hàng" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-font", "nunito");
    await expect(page.locator("html")).toHaveAttribute("data-corner", "soft");
    const chromeAfterReload = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--color-frame-bg").trim(),
    );
    expect(chromeAfterReload.toLowerCase()).toBe("#0f2a6e");

    // 4. `/warehouse` is isolated: no user_choice, keeps warehouse teal chrome and default font/corners.
    await page.goto("/warehouse");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-font");
    await expect(page.locator("html")).not.toHaveAttribute("data-corner");
    const warehouseChrome = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--color-frame-bg").trim(),
    );
    expect(warehouseChrome.toLowerCase()).toBe("#134e4a");
    await page.getByRole("button", { name: /^Tài khoản/ }).click();
    await expect(page.getByRole("menuitem", { name: "Giao diện", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");

    // 5. Return to `/admin`, sign out -> login page uses panel defaults (not ocean/nunito/soft).
    await page.goto("/admin/orders");
    await expect(page.locator("html")).toHaveAttribute("data-font", "nunito");
    await signOut(page);
    await expect(page.locator("html")).not.toHaveAttribute("data-font");
    await expect(page.locator("html")).not.toHaveAttribute("data-corner");
    const loginChrome = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--color-frame-bg").trim(),
    );
    expect(loginChrome.toLowerCase()).not.toBe("#0f2a6e");

    // 6. Sign back in -> user choices return -> "Về mặc định" resets cleanly.
    await signIn(page, ADMIN_2);
    await expect(page.locator("html")).toHaveAttribute("data-font", "nunito");
    await expect(page.locator("html")).toHaveAttribute("data-corner", "soft");

    await page.getByRole("button", { name: /^Tài khoản/ }).click();
    await page.getByRole("menuitem", { name: "Giao diện", exact: true }).click();
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: "Về mặc định" }).click();

    await expect(page.locator("html")).not.toHaveAttribute("data-font");
    await expect(page.locator("html")).not.toHaveAttribute("data-corner");
    const stored = await page.evaluate(() => ({
      appearance: window.localStorage.getItem("tinoleaf.appearance.admin"),
      theme: window.localStorage.getItem("tinoleaf.theme"),
    }));
    expect(stored).toEqual({ appearance: null, theme: null });

    // 7. Zero console errors / CSP violations / page errors.
    expect(consoleErrors, `console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  } finally {
    await context.close();
  }
});

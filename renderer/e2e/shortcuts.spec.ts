// End-to-end verification of the unified "Lối tắt" bar (`TableTab` + async `_tab-counts` + `SavedViews` A1)
// against the real Rust, Go, and PHP Shop servers (`E2E_SHOP=rust|go|php`):
// 1. Orders renders one "Lối tắt" tablist (replacing status chips) on the same row as "Ngày đặt" at 1440px,
//    loads live scoped badge counts asynchronously, and shows the seeded team shortcut "Đơn lớn từ 500k".
// 2. Clicking "Chờ xử lý" filters rows to pending orders whose total matches the badge count on the tab.
// 3. Clicking "Đơn lớn từ 500k" applies its saved rules & sort (`total >= 500000`, order `10482`).
// 4. Adding a filter condition reveals "+ Lưu lối tắt", saving a new shortcut persists across full page reload,
//    re-clicking it filters rows immediately, and deleting it cleans up.
// 5. Passes axe WCAG 2.2 AA and zero horizontal overflow at both 1440px light and 390px dark, plus Products tabs.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

interface OrderRowsPayload {
  data: Array<{ code?: string; total?: number; status?: string }>;
  total: number;
}

async function openTable(page: Page, path: string, caption: string) {
  await page.goto(path);
  const table = page.getByRole("table", { name: caption });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  return table;
}

function parseTabBadgeCount(label: string): number {
  const match = /(\d[\d.,]*)\s*$/.exec(label.trim());
  if (!match?.[1]) throw new Error(`Expected numeric badge at end of tab label, got: "${label}"`);
  return Number.parseInt(match[1].replace(/[.,]/g, ""), 10);
}

test.describe.serial("Shortcuts bar: preset tabs, async badge counts, and saved views", () => {
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("switches tabs with matching live badge counts, applies seeded & newly saved shortcuts across reload, and passes axe at 1440 light & 390 dark", async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      const table = await openTable(page, "/admin/orders", "Danh sách đơn hàng");

      const shortcuts = page.getByRole("tablist", { name: "Lối tắt" });
      await expect(shortcuts).toBeVisible();
      // Replaces the old status FilterChips row (never renders two tab strips).
      await expect(page.getByRole("group", { name: "Trạng thái" })).toHaveCount(0);

      // Wait for async _tab-counts badges to arrive on badge-enabled tabs.
      const allTab = shortcuts.getByRole("tab", { name: /^Tất cả\s+\d/ });
      const pendingTab = shortcuts.getByRole("tab", { name: /^Chờ xử lý\s+\d/ });
      const shippingTab = shortcuts.getByRole("tab", { name: /^Đang giao\s+\d/ });
      const cancelledTab = shortcuts.getByRole("tab", { name: "Đã huỷ", exact: true });
      const bigOrdersTab = shortcuts.getByRole("tab", { name: "Đơn lớn từ 500k", exact: true });

      await expect(allTab).toBeVisible();
      await expect(pendingTab).toBeVisible();
      await expect(shippingTab).toBeVisible();
      await expect(cancelledTab).toBeVisible();
      await expect(bigOrdersTab).toBeVisible();

      // Verify "Lối tắt" and "Ngày đặt" share the same horizontal toolbar row at 1440px when unfiltered,
      // and no tab is clipped inside the tablist.
      const shortcutsBox = await shortcuts.boundingBox();
      const datePreset = page.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" });
      const datePresetBox = await datePreset.boundingBox();
      expect(shortcutsBox).not.toBeNull();
      expect(datePresetBox).not.toBeNull();
      const shortcutsMidY = shortcutsBox!.y + shortcutsBox!.height / 2;
      const dateMidY = datePresetBox!.y + datePresetBox!.height / 2;
      expect(Math.abs(shortcutsMidY - dateMidY)).toBeLessThan(24);
      const unfilteredPresetWidth = datePresetBox!.width;

      const expectNoClippedTabs = async (contextLabel: string) => {
        const metrics = await shortcuts.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const tabs = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]')).map((tab) => {
            const tr = tab.getBoundingClientRect();
            return {
              text: (tab.textContent ?? "").trim(),
              left: tr.left,
              right: tr.right,
            };
          });
          return {
            clientWidth: el.clientWidth,
            scrollWidth: el.scrollWidth,
            left: rect.left,
            right: rect.right,
            tabs,
          };
        });
        expect(metrics.scrollWidth, `${contextLabel}: tablist scrollWidth <= clientWidth`).toBeLessThanOrEqual(
          metrics.clientWidth + 1,
        );
        for (const tab of metrics.tabs) {
          expect(tab.left, `${contextLabel}: tab "${tab.text}" left unclipped`).toBeGreaterThanOrEqual(
            metrics.left - 1,
          );
          expect(tab.right, `${contextLabel}: tab "${tab.text}" right unclipped`).toBeLessThanOrEqual(
            metrics.right + 1,
          );
        }
      };

      await expectNoClippedTabs("1440px chưa lọc");

      await expectNoSideScroll(page, "dải lối tắt đơn hàng 1440px sáng");
      await expectNoViolations(page, "dải lối tắt đơn hàng 1440px sáng");

      // Check 1440px filtered + 7-day range + "+ Lưu lối tắt": date range drops cleanly onto its own
      // right-aligned row below the shortcuts bar, zero tabs are clipped, and "7 ngày" shrinks to fit content.
      const sevenDaysRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && Boolean(url.searchParams.get("filter[placed_at]"));
      });
      await datePreset.selectOption("7d");
      await sevenDaysRes;
      await expect(page.getByRole("button", { name: "+ Lưu lối tắt" })).toBeVisible();
      await expectNoClippedTabs("1440px đang lọc + 7 ngày");

      const dateGroup = page.getByRole("group", { name: "Ngày đặt" });
      const customizeBtn = page.getByRole("button", { name: "Tùy chỉnh bảng" });
      const [filteredShortcutsBox, filteredPresetBox, dateGroupBox, customizeBox] = await Promise.all([
        shortcuts.boundingBox(),
        datePreset.boundingBox(),
        dateGroup.boundingBox(),
        customizeBtn.boundingBox(),
      ]);
      expect(filteredShortcutsBox).not.toBeNull();
      expect(filteredPresetBox).not.toBeNull();
      expect(dateGroupBox).not.toBeNull();
      expect(customizeBox).not.toBeNull();
      // "7 ngày" preset control fits its text snugly (narrower than "Ngày đặt: tất cả").
      expect(filteredPresetBox!.width).toBeLessThan(unfilteredPresetWidth - 20);
      // Date range row sits cleanly below the shortcuts bar and flush right with "Tùy chỉnh bảng".
      expect(dateGroupBox!.y).toBeGreaterThanOrEqual(filteredShortcutsBox!.y + filteredShortcutsBox!.height - 1);
      expect(
        Math.abs(dateGroupBox!.x + dateGroupBox!.width - (customizeBox!.x + customizeBox!.width)),
      ).toBeLessThanOrEqual(2);
      await expectNoSideScroll(page, "dải lối tắt đơn hàng 1440px đang lọc 7 ngày");

      // Check 1280px (sidebar open) in both filtered and unfiltered states: never clips any tab.
      await page.setViewportSize({ width: 1280, height: 800 });
      await expectNoClippedTabs("1280px đang lọc + 7 ngày");
      await expectNoSideScroll(page, "dải lối tắt đơn hàng 1280px đang lọc");
      const clearDateRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && !url.searchParams.has("filter[placed_at]");
      });
      await datePreset.selectOption("");
      await clearDateRes;
      await expectNoClippedTabs("1280px chưa lọc");
      await expectNoSideScroll(page, "dải lối tắt đơn hàng 1280px chưa lọc");
      await page.setViewportSize({ width: 1440, height: 900 });

      // 1. Click "Chờ xử lý" -> filtered row total matches the badge count on the tab.
      const pendingBadgeCount = parseTabBadgeCount((await pendingTab.textContent()) ?? "");
      expect(pendingBadgeCount).toBeGreaterThan(0);

      const pendingRowsRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && url.searchParams.get("tab") === "pending";
      });
      await pendingTab.click();
      const pendingRows = (await (await pendingRowsRes).json()) as OrderRowsPayload;
      expect(pendingRows.total).toBe(pendingBadgeCount);
      expect(pendingRows.data.every((row) => row.status === "new")).toBe(true);
      await expect(page).toHaveURL(/tab=pending/);

      // 2. Click seeded team shortcut "Đơn lớn từ 500k" -> order 10482 (515.000 ₫) matches.
      const bigOrdersRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && url.searchParams.get("sort") === "total";
      });
      await bigOrdersTab.click();
      const bigOrdersRows = (await (await bigOrdersRes).json()) as OrderRowsPayload;
      expect(bigOrdersRows.total).toBeGreaterThanOrEqual(1);
      expect(bigOrdersRows.data.every((row) => (row.total ?? 0) >= 500_000)).toBe(true);
      await expect(table.getByRole("link", { name: "10482", exact: true })).toBeVisible();

      // 3. Switch to "Chờ xử lý", add an advanced filter rule (total >= 300000), and save "+ Lưu lối tắt".
      const backPendingRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/orders" &&
          url.searchParams.get("tab") === "pending" &&
          !url.searchParams.has("rules")
        );
      });
      await shortcuts.getByRole("tab", { name: /^Chờ xử lý/ }).click();
      await backPendingRes;

      await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
      const filterDialog = page.getByRole("dialog", { name: "Bộ lọc" });
      await expect(filterDialog).toBeVisible();
      await filterDialog.getByRole("button", { name: "Thêm điều kiện" }).click();
      await filterDialog.getByRole("combobox", { name: "Trường điều kiện 1" }).selectOption("total");
      await filterDialog.getByRole("combobox", { name: "Toán tử điều kiện 1" }).selectOption("gte");
      await filterDialog.getByRole("textbox", { name: "Giá trị điều kiện 1" }).fill("300000");

      const ruleFilteredRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/orders" &&
          url.searchParams.get("tab") === "pending" &&
          Boolean(url.searchParams.get("rules"))
        );
      });
      await filterDialog.getByRole("button", { name: "Áp dụng" }).click();
      const expectedSavedTotal = ((await (await ruleFilteredRes).json()) as OrderRowsPayload).total;
      expect(expectedSavedTotal).toBeGreaterThanOrEqual(1);
      await page.keyboard.press("Escape");

      const saveTrigger = page.getByRole("button", { name: "+ Lưu lối tắt" });
      await expect(saveTrigger).toBeVisible();
      await saveTrigger.click();

      const saveDialog = page.getByRole("dialog", { name: "Lưu lối tắt" });
      await expect(saveDialog).toBeVisible();
      await expectNoSideScroll(page, "hộp thoại lưu lối tắt 1440px");
      await expectNoViolations(page, "hộp thoại lưu lối tắt 1440px");

      const shortcutName = "Đơn chờ từ 300k";
      await saveDialog.getByLabel("Tên lối tắt").fill(shortcutName);
      await saveDialog.getByRole("switch", { name: "Chia sẻ cho cả nhóm" }).click();
      await saveDialog.getByRole("button", { name: "Lưu" }).click();
      await expect(saveDialog).toBeHidden();

      const createdTab = page.getByRole("tablist", { name: "Lối tắt" }).getByRole("tab", { name: shortcutName });
      await expect(createdTab).toHaveAttribute("aria-selected", "true");

      // 4. Navigate to clean /admin/orders (fresh reload), verify the saved shortcut is on the bar and filters on click.
      await openTable(page, "/admin/orders", "Danh sách đơn hàng");
      const reloadedShortcutTab = page
        .getByRole("tablist", { name: "Lối tắt" })
        .getByRole("tab", { name: shortcutName, exact: true });
      await expect(reloadedShortcutTab).toBeVisible();

      const applySavedRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/orders" &&
          url.searchParams.get("tab") === "pending" &&
          Boolean(url.searchParams.get("rules"))
        );
      });
      await reloadedShortcutTab.click();
      const appliedPayload = (await (await applySavedRes).json()) as OrderRowsPayload;
      expect(appliedPayload.total).toBe(expectedSavedTotal);
      expect(appliedPayload.data.every((row) => row.status === "new" && (row.total ?? 0) >= 300_000)).toBe(true);

      // 5. Delete the newly created shortcut so the database returns to its clean seeded state.
      await page.getByRole("button", { name: `Thao tác lối tắt ${shortcutName}` }).click();
      await page.getByRole("menuitem", { name: "Xóa lối tắt" }).click();
      const deleteDialog = page.getByRole("dialog", { name: `Xóa lối tắt "${shortcutName}"?` });
      await expect(deleteDialog).toBeVisible();
      await deleteDialog.getByRole("button", { name: "Xóa", exact: true }).click();
      await expect(
        page.getByRole("tablist", { name: "Lối tắt" }).getByRole("tab", { name: shortcutName }),
      ).toHaveCount(0);

      // 6. Verify 390px dark theme layout, visible right scroll cue, & WCAG 2.2 AA on Orders and Products shortcuts bars.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.localStorage.setItem("tinoleaf.theme", "dark"));
      await page.reload();
      const mobileShortcuts = page.getByRole("tablist", { name: "Lối tắt" });
      await expect(mobileShortcuts).toBeVisible();
      await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
      const mobileOverflow = await mobileShortcuts.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(mobileOverflow.scrollWidth).toBeGreaterThan(mobileOverflow.clientWidth);
      await expect(mobileShortcuts.locator('..').locator('[data-scroll-fade="right"]')).toHaveCSS("opacity", "1");
      await expectNoSideScroll(page, "dải lối tắt đơn hàng 390px tối");
      await expectNoViolations(page, "dải lối tắt đơn hàng 390px tối");

      await page.goto("/admin/products");
      const productShortcuts = page.getByRole("tablist", { name: "Lối tắt" });
      await expect(productShortcuts.getByRole("tab", { name: "Tất cả", exact: true })).toBeVisible();
      await expect(productShortcuts.getByRole("tab", { name: "Đang bán", exact: true })).toBeVisible();
      await expect(productShortcuts.getByRole("tab", { name: /^Sắp hết hàng\s+\d/ })).toBeVisible();
      await expectNoSideScroll(page, "dải lối tắt sản phẩm 390px tối");
      await expectNoViolations(page, "dải lối tắt sản phẩm 390px tối");
    } finally {
      await page.close();
    }
  });
});

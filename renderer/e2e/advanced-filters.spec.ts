// DateRangeFilter (`filter[placed_at]=from..to`) and sentence-based advanced filter builder (`?rules=...`)
// against the real Rust, Go, and PHP Shop servers (`E2E_SHOP=rust|go|php`):
// - Selects a quick date preset on Orders ("7 ngày"), adds 2 Vietnamese sentence conditions ("Tổng từ (≥) 200.000 ₫"
//   and "Trạng thái là Chờ xử lý"), verifies filtered rows + natural chips + URL persistence across full reload,
//   removes a single rule chip via ×, and passes axe WCAG 2.2 AA + zero horizontal overflow at 1440px and 390px.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

interface RowsPayload {
  data: Array<{ code?: string; total?: number; status?: string }>;
  total: number;
}

async function openOrders(page: Page) {
  await page.goto("/admin/orders");
  const table = page.getByRole("table", { name: "Danh sách đơn hàng" });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  return table;
}

test.describe.serial("DateRangeFilter and sentence advanced filters", () => {
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("combines DateRangeFilter with 2 sentence rules, persists across URL reload, removes single chip, and passes axe at 1440 and 390", async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      const table = await openOrders(page);

      // 1. Select "7 ngày" preset on DateRangeFilter("placed_at").
      const presetRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && Boolean(url.searchParams.get("filter[placed_at]"));
      });
      await page.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" }).selectOption("7d");
      const presetPayload = (await (await presetRes).json()) as RowsPayload;
      expect(presetPayload.total).toBeGreaterThanOrEqual(1);
      expect(presetPayload.total).toBeLessThan(300);

      const dateChip = page.getByText(/^Ngày đặt: \d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}$/);
      await expect(dateChip).toBeVisible();
      const dateChipText = ((await dateChip.textContent()) ?? "").trim();

      // 2. Open "Bộ lọc" popover and add 2 Vietnamese sentence conditions:
      //    Row 1: Tổng từ (≥) 200.000 ₫
      //    Row 2: và Trạng thái là Chờ xử lý
      await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Bộ lọc" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText("Đơn hàng khớp")).toBeVisible();

      await dialog.getByRole("button", { name: "Thêm điều kiện" }).click();
      await dialog.getByRole("combobox", { name: "Trường điều kiện 1" }).selectOption("total");
      await dialog.getByRole("combobox", { name: "Toán tử điều kiện 1" }).selectOption("gte");
      await dialog.getByRole("textbox", { name: "Giá trị điều kiện 1" }).fill("200000");

      await dialog.getByRole("button", { name: "Thêm điều kiện" }).click();
      await expect(dialog.getByText("và", { exact: true })).toBeVisible();
      await dialog.getByRole("combobox", { name: "Trường điều kiện 2" }).selectOption("status");
      await dialog.getByRole("combobox", { name: "Toán tử điều kiện 2" }).selectOption("eq");
      await dialog.getByRole("combobox", { name: "Giá trị điều kiện 2" }).selectOption("new");

      await expectNoSideScroll(page, "khung câu điều kiện nâng cao 1440px");
      await expectNoViolations(page, "khung câu điều kiện nâng cao 1440px");

      const expectedRules = JSON.stringify({
        match: "all",
        rules: [
          { field: "total", op: "gte", value: 200000 },
          { field: "status", op: "eq", value: "new" },
        ],
      });
      const rulesRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/orders" &&
          Boolean(url.searchParams.get("filter[placed_at]")) &&
          url.searchParams.get("rules") === expectedRules
        );
      });
      await dialog.getByRole("button", { name: "Áp dụng" }).click();
      const rulesPayload = (await (await rulesRes).json()) as RowsPayload;
      expect(rulesPayload.total).toBeGreaterThanOrEqual(1);
      expect(rulesPayload.data.every((row) => (row.total ?? 0) >= 200_000 && row.status === "new")).toBe(true);

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();

      await expect(page.getByRole("button", { name: "Bộ lọc 2" })).toBeVisible();
      await expect(page.getByText("Tổng ≥ 200.000 đ", { exact: true })).toBeVisible();
      await expect(page.getByText("Trạng thái là Chờ xử lý", { exact: true })).toBeVisible();
      await expect(table.getByRole("link", { name: "10482", exact: true })).toBeVisible();

      // 3. Reload from URL -> date range, sentence rules, badge count, and natural chips persist intact.
      await page.reload();
      const reloadedTable = page.getByRole("table", { name: "Danh sách đơn hàng" });
      await expect(reloadedTable).toBeVisible();
      await expect(reloadedTable).not.toHaveAttribute("aria-busy", "true");
      await expect(page.getByText(dateChipText, { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Bộ lọc 2" })).toBeVisible();
      await expect(page.getByText("Tổng ≥ 200.000 đ", { exact: true })).toBeVisible();
      await expect(page.getByText("Trạng thái là Chờ xử lý", { exact: true })).toBeVisible();

      // 4. Removing one rule chip via × updates URL + _rows without dropping the remaining rule or date range.
      const singleRuleJson = JSON.stringify({
        match: "all",
        rules: [{ field: "status", op: "eq", value: "new" }],
      });
      const chipRemovedRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && url.searchParams.get("rules") === singleRuleJson;
      });
      await page.getByRole("button", { name: "Bỏ lọc Tổng ≥ 200.000 đ" }).click();
      expect((await chipRemovedRes).status()).toBe(200);
      await expect(page.getByText("Tổng ≥ 200.000 đ", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Trạng thái là Chờ xử lý", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Bộ lọc 1" })).toBeVisible();

      // 5. At 390px the date range waits behind the button too, which counts it: "Bộ lọc 2" opens the modal bottom sheet with
      // both, with zero overflow, and passes axe.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("button", { name: "Bộ lọc 2" }).click();
      const sheet = page.getByRole("dialog", { name: "Bộ lọc" });
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveAttribute("aria-modal", "true");
      await expect(sheet.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" })).toHaveValue("7d");
      await expect(sheet.getByRole("combobox", { name: "Trường điều kiện 1" })).toHaveValue("status");
      await expectNoSideScroll(page, "tấm trượt câu điều kiện 390px");
      await expectNoViolations(page, "tấm trượt câu điều kiện 390px");
    } finally {
      await page.close();
    }
  });
});

// End-to-end verification of the Excel-style selection summary bar (`schema/v1` 1.17)
// against the real Rust, Go, and PHP Shop servers (`E2E_SHOP=rust|go|php`):
// 1. Orders (`/admin/orders`, no `bulk_actions`) renders server `Rows.summaries` (`Tổng` & `Trung bình`) in `tfoot`
//    above pagination and enables row checkboxes without rendering an empty BulkBar.
// 2. Ticking 2 rows updates the bar immediately on the client (zero `/_rows/` requests) to `"Đã chọn 2 dòng"` with
//    the exact sum & average of the ticked rows; `"Xem tổng toàn bảng"` restores full-table summaries in 1 click.
// 3. Switching to the `"Chờ xử lý"` tab (`?tab=pending`) narrows server `Rows.summaries` to match the filtered scope.
// 4. Products (`/admin/products`, which also has bulk actions) renders multi-column summaries (`Giá bán` `Trung bình`
//    and `Tồn kho` `Tổng`) alongside its bulk toolbar.
// 5. Passes axe WCAG 2.2 AA and zero horizontal overflow at both 1440px light and 390px dark.
import { expect, test, type BrowserContext } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

interface SummaryBag {
  sum?: number;
  avg?: number;
  min?: number;
  max?: number;
}

interface RowsPayload {
  data: Array<{ _key: string; code?: string; total?: number; price?: number; stock?: number }>;
  total: number;
  summaries?: Record<string, SummaryBag>;
}

function formatVndVi(amount: number): string {
  const rounded = Math.round(amount).toLocaleString("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return `${rounded}\u00a0đ`;
}

function formatIntVi(value: number): string {
  return value.toLocaleString("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

test.describe.serial("Selection summary bar: server filtered totals and instant client row tally", () => {
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("tallies full query and ticked rows with zero network round-trips, narrows on tabs, and passes axe at 1440 light & 390 dark", async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });

      const initialOrdersResPromise = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders";
      });
      await page.goto("/admin/orders");
      const initialOrders = (await (await initialOrdersResPromise).json()) as RowsPayload;

      const table = page.getByRole("table", { name: "Danh sách đơn hàng" });
      await expect(table).toBeVisible();
      await expect(table).not.toHaveAttribute("aria-busy", "true");

      expect(initialOrders.total).toBeGreaterThanOrEqual(3);
      const allTotalSum = initialOrders.summaries?.total?.sum ?? 0;
      const allTotalAvg = initialOrders.summaries?.total?.avg ?? 0;
      expect(allTotalSum).toBeGreaterThan(0);
      expect(allTotalAvg).toBeGreaterThan(0);

      const bar = page.getByTestId("selection-summary-bar");
      await expect(bar).toBeVisible();
      await expect(bar).toHaveAttribute("aria-live", "polite");
      await expect(bar).toHaveAttribute("data-summary-mode", "all");
      await expect(bar).toContainText(`Tổng hợp ${formatIntVi(initialOrders.total)} đơn hàng`);
      await expect(bar).toContainText("Tổng tiền:");
      await expect(bar).toContainText("Tổng");
      await expect(bar).toContainText(formatVndVi(allTotalSum));
      await expect(bar).toContainText("Trung bình");
      await expect(bar).toContainText(formatVndVi(allTotalAvg));

      // Verify summary bar sits inside the table card right above the footer pagination / count line.
      const cardSection = table.locator("xpath=ancestor::section[1]");
      const cardBox = await cardSection.boundingBox();
      const barBox = await bar.boundingBox();
      expect(cardBox).not.toBeNull();
      expect(barBox).not.toBeNull();
      expect(barBox!.y).toBeGreaterThan(cardBox!.y);
      expect(barBox!.y + barBox!.height).toBeLessThan(cardBox!.y + cardBox!.height);

      // Count any `/admin/_rows/` requests while ticking rows -> must stay 0.
      let rowsFetchCountDuringSelection = 0;
      const onRequest = (req: { url(): string }) => {
        if (new URL(req.url()).pathname.startsWith("/admin/_rows/")) {
          rowsFetchCountDuringSelection += 1;
        }
      };
      page.on("request", onRequest);

      const bodyCheckboxes = table.locator("tbody").getByRole("checkbox");
      await expect(bodyCheckboxes).toHaveCount(initialOrders.data.length);

      await bodyCheckboxes.nth(0).click();
      await bodyCheckboxes.nth(1).click();

      const pickedSum = (initialOrders.data[0]?.total ?? 0) + (initialOrders.data[1]?.total ?? 0);
      const pickedAvg = pickedSum / 2;

      await expect(bar).toHaveAttribute("data-summary-mode", "selected");
      await expect(bar).toContainText("Đã chọn 2 dòng");
      await expect(bar).toContainText(formatVndVi(pickedSum));
      await expect(bar).toContainText(formatVndVi(pickedAvg));

      // Orders has no bulk_actions, so the empty BulkBar region above thead remains hidden.
      await expect(cardSection.locator(":scope > [role='region']")).toBeHidden();
      expect(rowsFetchCountDuringSelection).toBe(0);

      await expectNoSideScroll(page, "thanh tổng đơn hàng đã chọn 2 dòng 1440px sáng");
      await expectNoViolations(page, "thanh tổng đơn hàng đã chọn 2 dòng 1440px sáng");

      // Click "Xem tổng toàn bảng" -> clears selection immediately without fetching.
      await bar.getByRole("button", { name: "Xem tổng toàn bảng" }).click();
      await expect(bar).toHaveAttribute("data-summary-mode", "all");
      await expect(bar).toContainText(`Tổng hợp ${formatIntVi(initialOrders.total)} đơn hàng`);
      await expect(bar).toContainText(formatVndVi(allTotalSum));
      expect(rowsFetchCountDuringSelection).toBe(0);
      page.off("request", onRequest);

      // Switching to "Chờ xử lý" narrows the server summary to pending orders only.
      const pendingTab = page.getByRole("tablist", { name: "Lối tắt" }).getByRole("tab", { name: /^Chờ xử lý/ });
      const pendingResPromise = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && url.searchParams.get("tab") === "pending";
      });
      await pendingTab.click();
      const pendingOrders = (await (await pendingResPromise).json()) as RowsPayload;
      const pendingSum = pendingOrders.summaries?.total?.sum ?? 0;
      expect(pendingSum).toBeGreaterThan(0);
      expect(pendingSum).toBeLessThan(allTotalSum);
      await expect(bar).toContainText(`Tổng hợp ${formatIntVi(pendingOrders.total)} đơn hàng`);
      await expect(bar).toContainText(formatVndVi(pendingSum));

      // Open Products (`/admin/products`) -> multi-column summaries (`Giá bán` avg + `Tồn kho` sum) + real BulkBar.
      const productsResPromise = page.waitForResponse((res) => new URL(res.url()).pathname === "/admin/_rows/products");
      await page.goto("/admin/products");
      const productsPayload = (await (await productsResPromise).json()) as RowsPayload;
      const productsTable = page.getByRole("table", { name: "Danh sách sản phẩm" });
      await expect(productsTable).toBeVisible();

      const productBar = page.getByTestId("selection-summary-bar");
      await expect(productBar).toBeVisible();
      await expect(productBar).toContainText("Giá bán:");
      await expect(productBar).toContainText("Trung bình");
      await expect(productBar).toContainText(formatVndVi(productsPayload.summaries?.price?.avg ?? 0));
      await expect(productBar).toContainText("Tồn kho:");
      await expect(productBar).toContainText(`${formatIntVi(productsPayload.summaries?.stock?.sum ?? 0)}\u00a0cái`);

      const productCheckboxes = productsTable.locator("tbody").getByRole("checkbox");
      await productCheckboxes.nth(0).click();
      await productCheckboxes.nth(1).click();
      const prodSelectedAvg = ((productsPayload.data[0]?.price ?? 0) + (productsPayload.data[1]?.price ?? 0)) / 2;
      const prodSelectedStock = (productsPayload.data[0]?.stock ?? 0) + (productsPayload.data[1]?.stock ?? 0);
      await expect(productBar).toContainText("Đã chọn 2 dòng");
      await expect(productBar).toContainText(formatVndVi(prodSelectedAvg));
      await expect(productBar).toContainText(`${formatIntVi(prodSelectedStock)}\u00a0cái`);
      // Products DOES have bulk actions, so its BulkBar is visible alongside the summary footer.
      await expect(productsTable.locator("xpath=ancestor::section[1]").locator(":scope > [role='region']")).toBeVisible();

      // Verify 390px dark theme wrapping, contrast, and zero horizontal overflow.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.localStorage.setItem("tinoleaf.theme", "dark"));
      await page.goto("/admin/orders");
      await expect(page.getByTestId("selection-summary-bar")).toBeVisible();
      await expectNoSideScroll(page, "thanh tổng đơn hàng 390px tối");
      await expectNoViolations(page, "thanh tổng đơn hàng 390px tối");
    } finally {
      await page.close();
    }
  });
});

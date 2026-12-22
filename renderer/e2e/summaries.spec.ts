// End-to-end verification of the Excel-style selection summary bar (`schema/v1` 1.17)
// against the real Rust, Go, and PHP Shop servers (`E2E_SHOP=rust|go|php`):
// 1. Orders (`/admin/orders`) renders server `Rows.summaries` (`Tổng` & `Trung bình`) in `tfoot` directly above
//    pagination; ticking 2 rows updates immediately on the client (zero `/_rows/` requests) to `"Đã chọn 2 dòng"`
//    with exact sum & average, and `"Xem tổng toàn bảng"` / `"Xem tổng đã chọn"` toggles full-table vs selected
//    summaries without clearing ticked rows.
// 2. Switching to the `"Chờ xử lý"` tab (`?tab=pending`) narrows server `Rows.summaries` to pending orders only.
// 3. Products (`/admin/products`) renders multi-column summaries (`Giá bán:` `Trung bình` & `Tồn kho:` `Tổng`).
// 4. Customer detail (`/admin/customers/:id`) `has_many` orders relation table (which has zero `bulk_actions`)
//    computes customer-scoped summaries and enables tally-only row checkboxes while keeping any empty BulkBar hidden.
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
  data: Array<{
    _key: string;
    code?: string;
    total?: number;
    price?: number;
    stock?: number;
    orders_count?: number;
  }>;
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

  test("tallies full query and ticked rows with zero network round-trips, narrows on tabs & relations, and passes axe at 1440 light & 390 dark", async () => {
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
      await expect(bar).not.toContainText("Tổng:");
      await expect(bar).toContainText("Tổng");
      await expect(bar).toContainText(formatVndVi(allTotalSum));
      await expect(bar).toContainText("Trung bình");
      await expect(bar).toContainText(formatVndVi(allTotalAvg));

      // Verify summary bar sits inside the table card directly above pagination.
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
        const pathname = new URL(req.url()).pathname;
        if (pathname.startsWith("/admin/_rows/") || pathname.includes("/_relations/")) {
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
      expect(rowsFetchCountDuringSelection).toBe(0);

      await expectNoSideScroll(page, "thanh tổng đơn hàng đã chọn 2 dòng 1440px sáng");
      await expectNoViolations(page, "thanh tổng đơn hàng đã chọn 2 dòng 1440px sáng");

      // Click "Xem tổng toàn bảng" -> switches bar to full-table summary without clearing ticked rows or fetching.
      await bar.getByRole("button", { name: "Xem tổng toàn bảng" }).click();
      await expect(bar).toHaveAttribute("data-summary-mode", "all");
      await expect(bar).toContainText(`Tổng hợp ${formatIntVi(initialOrders.total)} đơn hàng`);
      await expect(bar).toContainText(formatVndVi(allTotalSum));
      await expect(bodyCheckboxes.nth(0)).toBeChecked();
      await expect(bodyCheckboxes.nth(1)).toBeChecked();
      await expect(bar.getByRole("button", { name: "Xem tổng đã chọn" })).toBeVisible();
      expect(rowsFetchCountDuringSelection).toBe(0);

      // Click "Xem tổng đã chọn" -> switches right back to selected totals without fetching.
      await bar.getByRole("button", { name: "Xem tổng đã chọn" }).click();
      await expect(bar).toHaveAttribute("data-summary-mode", "selected");
      await expect(bar).toContainText("Đã chọn 2 dòng");
      await expect(bar).toContainText(formatVndVi(pickedSum));
      expect(rowsFetchCountDuringSelection).toBe(0);

      // Peek full table again, then unticking a row automatically returns to selected mode; unticking all hides the button.
      await bar.getByRole("button", { name: "Xem tổng toàn bảng" }).click();
      await expect(bar).toHaveAttribute("data-summary-mode", "all");
      await bodyCheckboxes.nth(1).click();
      await expect(bar).toHaveAttribute("data-summary-mode", "selected");
      await expect(bar).toContainText("Đã chọn 1 dòng");
      await bodyCheckboxes.nth(0).click();
      await expect(bar).toHaveAttribute("data-summary-mode", "all");
      await expect(bar.getByRole("button")).toHaveCount(0);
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

      // Open Products (`/admin/products`) -> multi-column summaries (`Giá bán:` avg + `Tồn kho:` sum).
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

      // Open a Customer view page whose `has_many` orders relation table has ZERO bulk actions:
      // verifies relation-scoped `Rows.summaries` + tally-only checkboxes with hidden empty BulkBar.
      const custRes = await page.request.get("/admin/_rows/customers?per_page=25", {
        headers: { Accept: "application/json" },
      });
      const customers = (await custRes.json()) as RowsPayload;
      let chosenCustomerKey: string | null = null;
      for (const cust of customers.data) {
        const relCheck = await page.request.get(`/admin/_relations/customers/${cust._key}/orders/_rows?per_page=10`, {
          headers: { Accept: "application/json" },
        });
        if (relCheck.ok()) {
          const relJson = (await relCheck.json()) as RowsPayload;
          if (relJson.total >= 2) {
            chosenCustomerKey = String(cust._key);
            break;
          }
        }
      }
      expect(chosenCustomerKey).not.toBeNull();

      const relRowsPromise = page.waitForResponse((res) =>
        new URL(res.url()).pathname.endsWith(`/customers/${chosenCustomerKey}/orders/_rows`),
      );
      await page.goto(`/admin/customers/${chosenCustomerKey}`);
      const relOrders = (await (await relRowsPromise).json()) as RowsPayload;
      const relTable = page.getByRole("table", { name: "Đơn hàng của khách" });
      await expect(relTable).toBeVisible();

      const relSum = relOrders.summaries?.total?.sum ?? 0;
      expect(relSum).toBeGreaterThan(0);
      expect(relSum).toBeLessThan(allTotalSum);

      const relBar = page.getByTestId("selection-summary-bar");
      await expect(relBar).toBeVisible();
      await expect(relBar).toContainText(formatVndVi(relSum));

      const relCheckboxes = relTable.locator("tbody").getByRole("checkbox");
      await expect(relCheckboxes).toHaveCount(relOrders.data.length);
      await relCheckboxes.nth(0).click();
      await relCheckboxes.nth(1).click();
      await expect(relBar).toHaveAttribute("data-summary-mode", "selected");
      await expect(relBar).toContainText("Đã chọn 2 dòng");
      // `has_many` relation has no bulk actions -> empty BulkBar stays hidden!
      await expect(relTable.locator("xpath=ancestor::div[contains(@class,'min-w-0')][1]").locator(":scope > [role='region']")).toBeHidden();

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

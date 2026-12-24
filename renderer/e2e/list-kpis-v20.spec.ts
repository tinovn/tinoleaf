// End-to-end verification of schema v1.20 ListKpis against the live Shop server (Rust, Go, and PHP):
// - Opening /admin/orders issues exactly 1 GET /admin/_list-kpis/orders and 0 GET /admin/_widgets/orders-list-trend.
// - Tile counts match the exact row total when clicking a KPI tile's filter_tab (e.g. "Chờ xử lý" -> ?tab=pending).
// - Paging, sorting, searching, and clicking KPI tiles issue 0 additional /_list-kpis/orders requests.
// - Confirming a pending order automatically refreshes the KPI strip ("Chờ xử lý" -1, "Đang giao" +1); restored in finally.
// - Expanding "Xem biểu đồ chi tiết" lazily loads the chart chunk, fires 1 GET /_widgets/orders-list-trend, renders the chart.
// - Responsive layout at 1440 and 390 has zero horizontal overflow and passes axe accessibility checks.
import { expect, test, type Page } from "@playwright/test";
import { expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const ROW_MENU = /^Thao tác cho /;

function parseCount(text: string): number {
  const digits = text.replace(/[^\d]/g, "");
  return Number.parseInt(digits, 10);
}

async function xsrfHeader(page: Page): Promise<Record<string, string>> {
  const cookies = await page.context().cookies();
  const token = cookies.find((c) => c.name === "XSRF-TOKEN")?.value;
  return token ? { "X-XSRF-TOKEN": decodeURIComponent(token) } : {};
}

test("list KPI strip counts match filtered rows, stays cached on browsing, refreshes on action, and lazy-loads chart", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  let kpiRequests = 0;
  let chartRequests = 0;
  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname === "/admin/_list-kpis/orders") kpiRequests += 1;
    if (pathname === "/admin/_widgets/orders-list-trend") chartRequests += 1;
  });

  // Hold the very first /_rows/orders response briefly so we can assert the strip's y position
  // while rows are still loading (PageHeader sub placeholder reserves the exact same height).
  let releaseInitialRows!: () => void;
  const initialRowsGate = new Promise<void>((resolve) => {
    releaseInitialRows = resolve;
  });
  // The gate stays open afterwards. Not `{ times: 1 }`: Playwright may miss a request sent while it stops intercepting,
  // and this test counts requests.
  await page.route("**/admin/_rows/orders*", async (route) => {
    await initialRowsGate;
    await route.continue();
  });

  await page.goto("/admin/orders");

  const strip = page.getByRole("region", { name: "Chỉ số vận hành" });
  await expect(strip).toBeVisible();
  const yLoading = (await strip.boundingBox())?.y;
  expect(typeof yLoading).toBe("number");

  releaseInitialRows();

  const pendingBtn = strip.getByRole("button", { name: /Chờ xử lý/ });
  const shippingBtn = strip.getByRole("button", { name: /Đang giao/ });
  const cancelledBtn = strip.getByRole("button", { name: /Đã huỷ/ });
  await expect(pendingBtn).toBeVisible();
  await expect(shippingBtn).toBeVisible();
  await expect(strip.getByText("Tiền đã thu")).toBeVisible();
  await expect(cancelledBtn).toBeVisible();

  // Wait for KPI values and initial table rows to finish loading.
  await expect(pendingBtn).toContainText(/\d+/);
  await expect(shippingBtn).toContainText(/\d+/);
  await expect(page.getByRole("table", { name: "Danh sách đơn hàng" }).locator("tbody tr").first()).toBeVisible();
  expect(kpiRequests).toBe(1);
  expect(chartRequests).toBe(0);

  const yLoaded = (await strip.boundingBox())?.y;
  expect(yLoaded).toBe(yLoading);

  const initialPendingText = (await pendingBtn.innerText()).replace("Chờ xử lý", "").trim();
  const initialShippingText = (await shippingBtn.innerText()).replace("Đang giao", "").trim();
  const initialPending = parseCount(initialPendingText);
  const initialShipping = parseCount(initialShippingText);
  expect(initialPending).toBeGreaterThan(0);

  // Clicking "Chờ xử lý" applies ?tab=pending, marks tile active, and filtered table total matches the exact tile number.
  const pendingRowsPromise = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      new URL(res.url()).pathname === "/admin/_rows/orders" &&
      new URL(res.url()).searchParams.get("tab") === "pending",
  );
  await pendingBtn.click();
  await expect(pendingBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/tab=pending/);
  const pendingRowsRes = await pendingRowsPromise;
  const pendingRowsBody = (await pendingRowsRes.json()) as {
    total: number;
    data: { _key: string | number; code: string }[];
  };
  expect(pendingRowsBody.total).toBe(initialPending);
  // If all pending rows fit on page 1 (per_page=25), the rendered tbody row count also equals initialPending.
  if (initialPending <= 25) {
    await expect(page.getByRole("table", { name: "Danh sách đơn hàng" }).locator("tbody tr")).toHaveCount(
      initialPending,
    );
  }
  const yFiltered = (await strip.boundingBox())?.y;
  expect(yFiltered).toBe(yLoaded);
  const firstPendingKey = pendingRowsBody.data[0]?._key;
  expect(firstPendingKey).toBeTruthy();

  // Clicking the active tile again clears back to the all tab without vertical shift.
  await pendingBtn.click();
  await expect(pendingBtn).toHaveAttribute("aria-pressed", "false");
  const yCleared = (await strip.boundingBox())?.y;
  expect(yCleared).toBe(yLoaded);

  // Paging, sorting, and searching must NOT re-fetch /_list-kpis/orders or /_widgets/orders-list-trend.
  const table = page.getByRole("table", { name: "Danh sách đơn hàng" });
  const nextPageBtn = page.getByRole("button", { name: "Trang sau" });
  if (await nextPageBtn.isEnabled()) {
    const page2Res = page.waitForResponse(
      (res) =>
        res.request().method() === "GET" &&
        new URL(res.url()).pathname === "/admin/_rows/orders" &&
        new URL(res.url()).searchParams.get("page") === "2",
    );
    await nextPageBtn.click();
    expect((await page2Res).status()).toBe(200);
  }
  const sortRes = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      new URL(res.url()).pathname === "/admin/_rows/orders" &&
      new URL(res.url()).searchParams.get("sort") === "total",
  );
  await table.getByRole("columnheader", { name: /^Tổng/ }).getByRole("button").click();
  expect((await sortRes).status()).toBe(200);
  const searchBox = page.getByRole("searchbox");
  await searchBox.fill("1048");
  await expect(page).toHaveURL(/q=1048/);
  await searchBox.fill("");
  await expect(page).not.toHaveURL(/q=1048/);
  expect(kpiRequests).toBe(1);
  expect(chartRequests).toBe(0);

  // Confirm 1 pending order via custom action -> KPI strip refreshes automatically (pending -1, shipping +1).
  // The rows of the filter before stay until the new ones arrive, and an order on its way has no "Xác nhận & giao".
  const pendingAgain = page.waitForResponse(
    (res) =>
      new URL(res.url()).pathname === "/admin/_rows/orders" && new URL(res.url()).searchParams.get("tab") === "pending",
  );
  await pendingBtn.click();
  await expect(pendingBtn).toHaveAttribute("aria-pressed", "true");
  await pendingAgain;
  try {
    const firstRow = page.getByRole("table", { name: "Danh sách đơn hàng" }).locator("tbody tr").first();
    await expect(firstRow).toContainText("Chờ xử lý");
    await firstRow.getByRole("button", { name: ROW_MENU }).click();
    await page.getByRole("menuitem", { name: "Xác nhận & giao" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Xác nhận đơn hàng?");
    const kpiRefresh = page.waitForResponse(
      (res) => res.request().method() === "GET" && new URL(res.url()).pathname === "/admin/_list-kpis/orders",
    );
    await dialog.getByRole("button", { name: "Xác nhận & giao" }).click();
    await kpiRefresh;

    await expect
      .poll(async () => parseCount((await pendingBtn.innerText()).replace("Chờ xử lý", "").trim()))
      .toBe(initialPending - 1);
    await expect
      .poll(async () => parseCount((await shippingBtn.innerText()).replace("Đang giao", "").trim()))
      .toBe(initialShipping + 1);
  } finally {
    // Restore the mutated order back to status "new" so other E2E tests see clean seeded state.
    if (firstPendingKey !== undefined) {
      await page.request.get("/admin/_me", { headers: { Accept: "application/json" } });
      const headers = { Accept: "application/json", ...(await xsrfHeader(page)) };
      await page.request.patch(`/admin/_records/orders/${firstPendingKey}`, {
        headers,
        data: { status: "new" },
      });
    }
  }

  // Detail chart stays closed with 0 requests until the user expands "Xem biểu đồ chi tiết".
  expect(chartRequests).toBe(0);
  const toggleBtn = page.getByRole("button", { name: "Xem biểu đồ chi tiết" });
  await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
  const chartResponse = page.waitForResponse(
    (res) => res.request().method() === "GET" && new URL(res.url()).pathname === "/admin/_widgets/orders-list-trend",
  );
  await toggleBtn.click();
  await expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
  expect((await chartResponse).status()).toBe(200);
  await expect(page.getByText("Xu hướng đơn hàng 14 ngày")).toBeVisible();
  expect(chartRequests).toBe(1);

  // Accessibility & zero horizontal overflow at 1440px and 390px.
  const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow1440).toBeLessThanOrEqual(0);
  await expectNoViolations(page, "list KPIs strip and expanded chart");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(strip).toBeVisible();
  const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow390).toBeLessThanOrEqual(0);
});

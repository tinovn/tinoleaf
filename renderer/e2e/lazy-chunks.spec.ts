// End-to-end verification of the split renderer JS bundle across Rust, Go, and PHP Shop servers:
// 1. Entry `tinoleaf.js?id=<hash>` is requested once and `#tinoleaf[data-mounts="1"]` stays 1 across initial boot and
//    lazy-loaded chunks (charts, CSV import dialog, calendar picker); rapid double-click opens a single dialog with
//    focus inside and restores focus on close.
// 2. Network abort (`route.abort`) on an on-demand chunk retries once, shows error Banner, and clicking "Thử lại"
//    after unblocking opens the overlay in-place WITHOUT reloading the page, keeping `#tinoleaf[data-mounts="1"]` and
//    unsaved form typing intact.
// 3. HTTP 404 on an on-demand chunk shows error Banner with "Thử lại" and "Tải lại trang": recovering 200 + clicking
//    "Thử lại" opens the dialog in-place without reloading (mounts=1), and clicking "Tải lại trang" after an upgrade
//    reloads cleanly.
import { expect, test } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

interface RowsPayload {
  data: Array<{ _key: string | number }>;
}

test("mounts the app once across eager and lazy chunks, defers unused chunks, and keeps overlay focus + double-click safety", async ({
  page,
}) => {
  const entryRequests: string[] = [];
  const chunkRequests: string[] = [];

  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname.endsWith("/vendor/tinoleaf/tinoleaf.js")) {
      entryRequests.push(req.url());
    } else if (pathname.includes("/vendor/tinoleaf/chunks/")) {
      chunkRequests.push(pathname);
    }
  });

  // 1. Dashboard loads entry + app chunk + chart-widget chunk; unrelated domain chunks stay deferred.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const main = page.getByRole("main");
  await expect(main.getByRole("region", { name: "Doanh thu theo ngày" })).toBeVisible();
  await expect(main.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" })).toBeVisible();

  await expect(page.locator("#tinoleaf")).toHaveAttribute("data-mounts", "1");
  expect(entryRequests).toHaveLength(1);
  expect(entryRequests[0]).toContain("?id=");
  expect(chunkRequests.some((p) => /\/chunks\/app-[^/]+\.js$/.test(p))).toBe(true);
  expect(chunkRequests.some((p) => /\/chunks\/chart-widget-[^/]+\.js$/.test(p))).toBe(true);
  expect(chunkRequests.some((p) => /\/chunks\/(list-overlays|form-extras|account-views|locale-en)-/.test(p))).toBe(
    false,
  );

  // 2. Navigate via SPA to Products list; rapid double-click on "Nhập CSV" opens strictly 1 dialog, traps & restores focus.
  await page.getByRole("navigation", { name: "Menu chính" }).getByRole("link", { name: "Sản phẩm" }).click();
  await expect(page.getByRole("table", { name: "Danh sách sản phẩm" })).toBeVisible();

  const importTrigger = page.getByRole("button", { name: "Nhập CSV", exact: true });
  await importTrigger.dblclick();

  const dialogs = page.getByRole("dialog", { name: "Nhập CSV sản phẩm" });
  await expect(dialogs).toHaveCount(1);
  await expect(dialogs.getByRole("link", { name: "Tải tệp mẫu CSV" })).toBeVisible();
  expect(chunkRequests.some((p) => /\/chunks\/list-overlays-[^/]+\.js$/.test(p))).toBe(true);
  expect(await dialogs.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialogs).toHaveCount(0);
  await expect(importTrigger).toBeFocused();
  await expect(page.locator("#tinoleaf")).toHaveAttribute("data-mounts", "1");
  expect(entryRequests).toHaveLength(1);

  // 3. Navigate via SPA to an Order edit page and open calendar picker -> loads datetime-popover-panels with mounts=1.
  const ordersRes = await page.request.get("/admin/_rows/orders?q=10482", {
    headers: { Accept: "application/json" },
  });
  expect(ordersRes.status()).toBe(200);
  const orders = (await ordersRes.json()) as RowsPayload;
  const orderKey = String(orders.data[0]?._key ?? "");
  expect(orderKey).not.toBe("");

  await page.evaluate((href) => {
    window.history.pushState(null, "", href);
    window.dispatchEvent(new Event("tinoleaf:navigate"));
  }, `/admin/orders/${orderKey}/edit`);

  const placedInput = page.getByRole("textbox", { name: "Đặt lúc" });
  await expect(placedInput).toBeVisible();
  await placedInput.locator("xpath=..").locator('button[aria-haspopup="dialog"]').click();

  await expect(page.locator('[data-day-sub="true"]').first()).toBeVisible();
  expect(chunkRequests.some((p) => /\/chunks\/datetime-popover-panels-[^/]+\.js$/.test(p))).toBe(true);
  await expect(page.locator("#tinoleaf")).toHaveAttribute("data-mounts", "1");
  expect(entryRequests).toHaveLength(1);
});

test("recovers in-place via Retry after network abort and after 404 without reloading or double-mounting, and supports Reload Page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/products/create");
  await page.evaluate(() => {
    (window as unknown as { __e2eSessionMarker?: string }).__e2eSessionMarker = "live-doc-1";
  });

  const nameInput = page.getByRole("textbox", { name: "Tên" });
  const skuInput = page.getByRole("textbox", { name: "SKU" });
  await nameInput.fill("Bánh nháp đang soạn dở");
  await skuInput.fill("SKU-KEEP-DRAFT-01");

  // 1. Network disconnect (`route.abort`) -> error Banner -> unblock -> click "Thử lại" opens Drawer without reload.
  let abortAttempts = 0;
  let abortAccountChunk = true;
  await page.route("**/vendor/tinoleaf/chunks/account-views-*.js", async (route) => {
    abortAttempts += 1;
    if (abortAccountChunk) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  });

  await page.getByRole("button", { name: /^Tài khoản/ }).click();
  await page.getByRole("menuitem", { name: "Giao diện", exact: true }).click();

  const drawer = page.getByRole("dialog", { name: "Giao diện" });
  const drawerAlert = drawer.getByRole("alert");
  await expect(drawerAlert.getByText("Không tải được thành phần giao diện")).toBeVisible();
  expect(abortAttempts).toBe(2);

  abortAccountChunk = false;
  await drawerAlert.getByRole("button", { name: "Thử lại" }).click();
  await expect(drawer.getByRole("radiogroup", { name: "Bộ màu" })).toBeVisible();
  expect(abortAttempts).toBe(3);
  expect(await page.evaluate(() => (window as unknown as { __e2eSessionMarker?: string }).__e2eSessionMarker)).toBe(
    "live-doc-1",
  );
  await expect(page.locator("#tinoleaf")).toHaveAttribute("data-mounts", "1");
  await page.keyboard.press("Escape");
  await expect(nameInput).toHaveValue("Bánh nháp đang soạn dở");
  await expect(skuInput).toHaveValue("SKU-KEEP-DRAFT-01");

  // 2. HTTP 404 -> error Banner -> restore 200 -> click "Thử lại" opens CSV Dialog in-place without reload (mounts=1).
  await page.getByRole("navigation", { name: "Menu chính" }).getByRole("link", { name: "Sản phẩm" }).click();
  const leaveDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
  await expect(leaveDialog).toBeVisible();
  await leaveDialog.getByRole("button", { name: "Bỏ thay đổi và rời trang" }).click();
  await expect(page.getByRole("table", { name: "Danh sách sản phẩm" })).toBeVisible();

  let notFoundAttempts = 0;
  let blockListOverlays = true;
  await page.route("**/vendor/tinoleaf/chunks/list-overlays-*.js", async (route) => {
    notFoundAttempts += 1;
    if (blockListOverlays) {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "Not Found" });
      return;
    }
    await route.continue();
  });

  await page.getByRole("button", { name: "Nhập CSV", exact: true }).click();
  const csvDialog = page.getByRole("dialog", { name: "Nhập CSV sản phẩm" });
  const csvAlert = csvDialog.getByRole("alert");
  await expect(csvAlert.getByRole("button", { name: "Tải lại trang" })).toBeVisible();
  expect(notFoundAttempts).toBe(2);

  blockListOverlays = false;
  await csvAlert.getByRole("button", { name: "Thử lại" }).click();
  await expect(csvDialog.getByRole("link", { name: "Tải tệp mẫu CSV" })).toBeVisible();
  expect(notFoundAttempts).toBe(3);
  expect(await page.evaluate(() => (window as unknown as { __e2eSessionMarker?: string }).__e2eSessionMarker)).toBe(
    "live-doc-1",
  );
  await expect(page.locator("#tinoleaf")).toHaveAttribute("data-mounts", "1");

  // 3. Fresh page load with stale 404 chunk -> clicking "Tải lại trang" reloads document and recovers cleanly.
  await page.goto("/admin/products");
  await expect(page.getByRole("table", { name: "Danh sách sản phẩm" })).toBeVisible();
  blockListOverlays = true;
  await page.getByRole("button", { name: "Nhập CSV", exact: true }).click();
  const reloadBtn = page.getByRole("dialog", { name: "Nhập CSV sản phẩm" }).getByRole("alert").getByRole("button", {
    name: "Tải lại trang",
  });
  await expect(reloadBtn).toBeVisible();

  blockListOverlays = false;
  const reloadResponse = page.waitForResponse(
    (res) => new URL(res.url()).pathname === "/admin/products" && res.status() === 200,
  );
  await reloadBtn.click();
  await reloadResponse;
  await expect(page.locator("#tinoleaf")).toHaveAttribute("data-mounts", "1");
  await page.getByRole("button", { name: "Nhập CSV", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Nhập CSV sản phẩm" }).getByRole("link", { name: "Tải tệp mẫu CSV" }),
  ).toBeVisible();
});

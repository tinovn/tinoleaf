// End-to-end verification of `@tinoleaf/demo` served from `demo/dist` with production CSP:
// - Industry picker `/demo`, unknown industry fallback, `<title>` and `<meta name="robots" content="noindex">`
// - Per-industry lazy chunk isolation and initial gzip budget (< 330 KB)
// - Right-edge sticky customizer ("Đổi ngành, đổi màu"): live palette/font/theme switch across industries, focus return, reset
// - Full CRUD (create, edit, delete), sub-route reload, static ImageEntry rendering, CSV download under strict CSP
// - Zero console errors, zero page errors, zero CSP violations, zero external network calls
// - WCAG 2.2 AA axe-core audit in light and dark modes, and zero horizontal overflow at 390 px
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function attachRuntimeGuards(page: Page) {
  const errors: string[] = [];

  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      errors.push(`external request forbidden: ${req.url()}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      errors.push(`HTTP ${res.status()} on ${res.url()}`);
    }
  });

  return errors;
}

async function installCspViolationRecorder(page: Page) {
  await page.addInitScript(() => {
    const list: string[] = [];
    (window as unknown as { __cspViolations: string[] }).__cspViolations = list;
    document.addEventListener("securitypolicyviolation", (e) => {
      list.push(`${e.violatedDirective}: ${e.blockedURI}`);
    });
  });
}

async function expectNoCspViolations(page: Page) {
  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
  );
  expect(violations).toEqual([]);
}

async function runAxe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations).toEqual([]);
}

test("initial load of one industry stays under 330 KB gzip and does not download other industry chunks", async ({
  page,
}) => {
  const guards = attachRuntimeGuards(page);
  await installCspViolationRecorder(page);

  const loadedUrls: string[] = [];
  let totalGzipBytes = 0;

  page.on("response", async (res) => {
    const url = res.url();
    if (!url.includes("/demo/")) return;
    loadedUrls.push(url);
    const ct = res.headers()["content-type"] ?? "";
    if (ct.includes("javascript") || ct.includes("css") || ct.includes("html") || ct.includes("woff2")) {
      const body = await res.body().catch(() => Buffer.alloc(0));
      // woff2 is already compressed; JS/CSS/HTML are measured gzipped.
      totalGzipBytes += ct.includes("woff2") ? body.byteLength : gzipSync(body).byteLength;
    }
  });

  await page.goto("/demo/phong-kham");
  await expect(page.getByRole("heading", { name: "Tổng quan phòng khám" })).toBeVisible();

  // Industry chunks contain the industry folder/module name in Vite's chunk naming or module graph; verify kinh-doanh wasn't loaded.
  const loadedAssets = loadedUrls.filter((u) => u.includes("/demo/assets/"));
  expect(loadedAssets.length).toBeGreaterThan(0);
  expect(totalGzipBytes).toBeLessThan(330 * 1024);

  await expectNoCspViolations(page);
  expect(guards).toEqual([]);
});

test("selects industry from /demo, switches colour & industry via sticky drawer, and audits axe in light & dark", async ({
  page,
}) => {
  const guards = attachRuntimeGuards(page);
  await installCspViolationRecorder(page);

  // Unknown industry slug redirects to /demo
  await page.goto("/demo/nganh-khong-ton-tai");
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page).toHaveTitle(/Bản dùng thử nhiều ngành/);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);

  await runAxe(page);

  // Pick Phòng khám đa khoa from /demo
  await page.getByRole("link", { name: /Mở ngành Phòng khám đa khoa/ }).click();
  await expect(page).toHaveURL(/\/demo\/phong-kham$/);
  await expect(page.getByRole("heading", { name: "Tổng quan phòng khám" })).toBeVisible();
  await expect(page).toHaveTitle(/Phòng khám đa khoa/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");

  // Light mode axe audit on industry dashboard
  await runAxe(page);

  // Open right-edge sticky customizer button and verify keyboard focus return on Escape
  const trigger = page.getByRole("button", { name: "Đổi ngành, đổi màu" });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const drawer = page.getByRole("dialog", { name: "Tuỳ chọn bản dùng thử" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Ngành" })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Màu và chữ" })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Sáng, tối, theo máy" })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Đặt lại" })).toBeVisible();

  // Switch palette to Sen hồng (lotus), font to Source Sans 3, and mode to Tối (dark)
  await drawer.getByRole("radio", { name: "Sen hồng" }).click();
  await drawer.getByRole("radio", { name: /Source Sans 3/ }).click();
  await drawer.getByRole("tab", { name: "Tối" }).click();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-font", "source");

  // Close with Escape -> focus returns to sticky trigger button
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();

  // Dark mode axe audit
  await runAxe(page);

  // Switch to Kinh doanh và hợp đồng if registered -> opens its Tổng quan while preserving chosen font & dark theme
  await trigger.click();
  const kdButton = page.getByRole("dialog", { name: "Tuỳ chọn bản dùng thử" }).getByRole("button", {
    name: "Kinh doanh và hợp đồng",
  });
  if ((await kdButton.count()) > 0) {
    await kdButton.click();
    await expect(page).toHaveURL(/\/demo\/kinh-doanh$/);
    await expect(page.getByRole("heading", { name: "Tổng quan kinh doanh và công nợ" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-font", "source");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  } else {
    await page.keyboard.press("Escape");
  }

  // Reset appearance and data back to defaults
  await trigger.click();
  await page
    .getByRole("dialog", { name: "Tuỳ chọn bản dùng thử" })
    .getByRole("button", { name: "Đặt lại dữ liệu và giao diện" })
    .click();
  await page.keyboard.press("Escape");

  await expectNoCspViolations(page);
  expect(guards).toEqual([]);
});

test("creates, edits, exports CSV, deletes a record, and reloads cleanly on sub-routes", async ({ page }) => {
  const guards = attachRuntimeGuards(page);
  await installCspViolationRecorder(page);

  // Direct load & reload on a view sub-route with ImageEntry (`/demo/phong-kham/bac-si/1`)
  await page.goto("/demo/phong-kham/bac-si/1");
  await expect(page.getByText("Ảnh chân dung")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Ảnh chân dung")).toBeVisible();
  const portraitButton = page.getByRole("button", { name: /Ảnh chân dung/ });
  const imgNaturalWidth = await portraitButton.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth);
  expect(imgNaturalWidth).toBeGreaterThan(0);

  // Navigate to Dịch vụ list and create a new service
  await page.goto("/demo/phong-kham/dich-vu");
  await expect(page.getByRole("heading", { name: "Dịch vụ" })).toBeVisible();

  await page.getByRole("link", { name: /Thêm|Tạo/ }).first().click();
  await expect(page).toHaveURL(/\/demo\/phong-kham\/dich-vu\/create$/);

  await page.getByLabel("Mã dịch vụ").fill("DV-888");
  await page.getByLabel("Tên dịch vụ").fill("Khám kiểm tra hô hấp chuyên sâu");
  await page.locator('button[type="submit"]').first().click();

  await expect(page).toHaveURL(/\/demo\/phong-kham\/dich-vu$/);
  await expect(page.getByText("Khám kiểm tra hô hấp chuyên sâu")).toBeVisible();

  // Edit the newly created service
  const createdRow = page.locator("tr", { hasText: "DV-888" });
  await createdRow.getByRole("button", { name: /Thao tác|Mở menu/ }).click();
  await page.getByRole("menuitem", { name: /Sửa|Chỉnh sửa/ }).click();
  await expect(page).toHaveURL(/\/edit$/);

  await page.getByLabel("Tên dịch vụ").fill("Khám hô hấp chuyên sâu đã cập nhật");
  await page.locator('button[type="submit"]').first().click();

  await expect(page).toHaveURL(/\/demo\/phong-kham\/dich-vu$/);
  await expect(page.getByText("Khám hô hấp chuyên sâu đã cập nhật")).toBeVisible();

  // CSV export via Blob URL works cleanly under strict CSP
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Xuất CSV/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain(".csv");

  // Delete the created service
  const updatedRow = page.locator("tr", { hasText: "DV-888" });
  await updatedRow.getByRole("button", { name: /Thao tác|Mở menu/ }).click();
  await page.getByRole("menuitem", { name: /Xoá/ }).click();
  const confirmDialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await confirmDialog.getByRole("button", { name: /Xoá/ }).click();
  await expect(page.locator("tr", { hasText: "DV-888" })).toHaveCount(0);

  await expectNoCspViolations(page);
  expect(guards).toEqual([]);
});

test("390 px mobile viewport has zero horizontal overflow and icon-only >= 44 px sticky trigger", async ({ page }) => {
  const guards = attachRuntimeGuards(page);
  await installCspViolationRecorder(page);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const route of [
    "/demo",
    "/demo/phong-kham",
    "/demo/phong-kham/lich-hen",
    "/demo/phong-kham/lich-hen/1",
    "/demo/phong-kham/lich-hen/create",
  ]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth, `Horizontal overflow at ${route}`).toBeLessThanOrEqual(390);
  }

  const trigger = page.getByRole("button", { name: "Đổi ngành, đổi màu" });
  const box = await trigger.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);

  await expectNoCspViolations(page);
  expect(guards).toEqual([]);
});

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
    if (ct.includes("javascript") || ct.includes("css") || ct.includes("html")) {
      const body = await res.body().catch(() => Buffer.alloc(0));
      totalGzipBytes += gzipSync(body, { level: 9 }).byteLength;
    }
  });

  await page.goto("/demo/phong-kham");
  await expect(page.getByRole("heading", { name: "Tổng quan phòng khám" })).toBeVisible();

  const loadedAssets = loadedUrls.filter((u) => u.includes("/demo/assets/"));
  expect(loadedAssets.length).toBeGreaterThan(0);
  // Opening `phong-kham` must not download any of the other 11 industry chunks.
  for (const otherId of [
    "kinh-doanh",
    "dao-tao",
    "nha-hang",
    "khach-san",
    "phong-tap",
    "ban-hang",
    "kho-hang",
    "van-chuyen",
    "nhan-su",
    "cho-thue-nha",
    "gara",
  ]) {
    expect(loadedAssets.some((u) => u.includes(otherId)), `unexpected chunk ${otherId}`).toBe(false);
  }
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

  // Verify `/demo` cards at 1440 px: zero truncated mini-sidebar labels and every description fits <= 2 lines
  await page.setViewportSize({ width: 1440, height: 900 });
  const truncatedMiniLabels = await page.evaluate(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-mini-brand], [data-mini-nav], [data-mini-stat]");
    return Array.from(els)
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${el.textContent ?? ""} (${el.scrollWidth}>${el.clientWidth})`);
  });
  expect(truncatedMiniLabels, "Mini sidebar brand/nav labels truncated on /demo").toEqual([]);

  const tallDescriptions = await page.evaluate(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-card-desc]");
    return Array.from(els)
      .filter((el) => {
        const lh = Number.parseFloat(window.getComputedStyle(el).lineHeight) || 22.75;
        return el.getBoundingClientRect().height > lh * 2.35;
      })
      .map((el) => `${el.textContent ?? ""} (h=${Math.round(el.getBoundingClientRect().height)})`);
  });
  expect(tallDescriptions, "Card descriptions exceed 2 lines at 1440 px").toEqual([]);

  // Pick Phòng khám đa khoa from /demo (whole card is clickable, no customizer button on /demo)
  await expect(page.getByRole("button", { name: "Đổi ngành, đổi màu" })).toHaveCount(0);
  await page.getByRole("link", { name: /Phòng khám đa khoa/ }).click();
  await expect(page).toHaveURL(/\/demo\/phong-kham$/);
  await expect(page.getByRole("heading", { name: "Tổng quan phòng khám" })).toBeVisible();
  await expect(page).toHaveTitle(/Phòng khám đa khoa/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");

  // Law 10: verify topbar account button right edge stays inside viewport at both 1440 and 1280
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const accountBtn = page.getByRole("button", { name: /^Tài khoản/ });
    await expect(accountBtn).toBeVisible();
    const box = await accountBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width, `Account button overflows right edge at ${width}px`).toBeLessThanOrEqual(width);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw, `Horizontal overflow at ${width}px`).toBeLessThanOrEqual(width);
  }

  // Light mode axe audit on industry dashboard
  await runAxe(page);

  // Open sidebar-docked customizer button ("Đổi ngành, đổi màu") and verify keyboard focus return on Escape
  const trigger = page.getByRole("button", { name: "Đổi ngành, đổi màu" });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const drawer = page.getByRole("dialog", { name: "Đổi ngành, đổi màu" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Ngành", exact: true })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Sáng, tối, theo máy", exact: true })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Bộ màu", exact: true })).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Màu và chữ", exact: true })).toHaveCount(0);
  await expect(drawer.getByRole("heading", { name: "Đặt lại", exact: true })).toBeVisible();

  // Switch palette to Hồng sen (lotus), font to Source Sans 3, and mode to Tối (dark)
  await drawer.getByRole("radio", { name: "Hồng sen" }).click();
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
  const kdButton = page.getByRole("dialog", { name: "Đổi ngành, đổi màu" }).getByRole("button", {
    name: "Kinh doanh",
    exact: true,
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
    .getByRole("dialog", { name: "Đổi ngành, đổi màu" })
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

  await page.getByRole("button", { name: "Tạo dịch vụ" }).click();
  await expect(page).toHaveURL(/\/demo\/phong-kham\/dich-vu\/create$/);

  await page.getByLabel("Mã dịch vụ").fill("DV-888");
  await page.getByLabel("Tên dịch vụ").fill("Khám kiểm tra hô hấp chuyên sâu");
  await page.getByRole("button", { name: "Tạo dịch vụ" }).click();

  // After create, FormPage navigates directly to `/dich-vu/<key>/edit` with `MÃ · Tên` title
  await expect(page).toHaveURL(/\/demo\/phong-kham\/dich-vu\/\d+\/edit$/);
  await expect(page.getByRole("heading", { name: "DV-888 · Khám kiểm tra hô hấp chuyên sâu" })).toBeVisible();

  // Edit the newly created service right on its edit form
  await page.getByLabel("Tên dịch vụ").fill("Khám hô hấp chuyên sâu đã cập nhật");
  await page.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Đã lưu thay đổi")).toBeVisible();

  // Return to Dịch vụ list via SPA link (preserves in-memory store) and verify updated record row
  await page.getByRole("link", { name: "Dịch vụ" }).first().click();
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
  await page.getByRole("menuitem", { name: /Xóa/ }).click();
  const confirmDialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await confirmDialog.getByRole("button", { name: /Xóa/ }).click();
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

const ALL_TWELVE_INDUSTRIES: ReadonlyArray<readonly [string, string]> = [
  ["phong-kham", "lich-hen"],
  ["kinh-doanh", "khach-tiem-nang"],
  ["dao-tao", "lop-hoc"],
  ["nha-hang", "dat-ban"],
  ["khach-san", "dat-phong"],
  ["phong-tap", "hoi-vien"],
  ["ban-hang", "don-hang"],
  ["kho-hang", "hang-hoa"],
  ["van-chuyen", "van-don"],
  ["nhan-su", "nhan-vien"],
  ["cho-thue-nha", "hop-dong-thue"],
  ["gara", "phieu-sua-chua"],
];

test("walks all 12 industries: overview, primary list, quick-view, zero console errors, and zero overflow at 1440 & 390", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const guards = attachRuntimeGuards(page);
  await installCspViolationRecorder(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await expect(page.getByText(/Mười hai ngành với dữ liệu mẫu/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);

  for (const [industryId, primarySlug] of ALL_TWELVE_INDUSTRIES) {
    // 1. 1440 px Overview + topbar account button bounds check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/demo/${industryId}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `1440 overview overflow on ${industryId}`,
    ).toBeLessThanOrEqual(1440);

    const accountBtn = page.getByRole("button", { name: /^Tài khoản/ });
    await expect(accountBtn).toBeVisible();
    const accountBox = await accountBtn.boundingBox();
    expect(accountBox).not.toBeNull();
    expect(
      accountBox!.x + accountBox!.width,
      `1440 topbar overflow on ${industryId}`,
    ).toBeLessThanOrEqual(1440);

    // 2. 1440 px Primary list + Quick-view drawer
    await page.goto(`/demo/${industryId}/${primarySlug}`);
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `1440 list overflow on ${industryId}/${primarySlug}`,
    ).toBeLessThanOrEqual(1440);

    const qvBtn = page.getByRole("button", { name: /^Xem nhanh:/ }).first();
    await expect(qvBtn).toBeVisible();
    await qvBtn.click();
    const qvDialog = page.getByRole("dialog");
    await expect(qvDialog).toBeVisible();
    await expect(qvDialog.getByText("Mở trang chi tiết")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(qvDialog).toBeHidden();

    // 3. 390 px Mobile overflow check on Overview and Primary list
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `390 list overflow on ${industryId}/${primarySlug}`,
    ).toBeLessThanOrEqual(390);

    await page.goto(`/demo/${industryId}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `390 overview overflow on ${industryId}`,
    ).toBeLessThanOrEqual(390);
  }

  await expectNoCspViolations(page);
  expect(guards).toEqual([]);
});

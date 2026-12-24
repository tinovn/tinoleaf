// Screenshots for the lead's visual review against the design (no baseline, nothing compared here). Skipped
// unless SHOTS_DIR is set (relative to renderer/):
//   ~/bin/rtest env CI=1 E2E_PORT=3600 SHOTS_DIR=e2e-shots bash scripts/e2e.sh shots </dev/null
// Each screen at 1440 in the light theme and at 390 in the dark theme.
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, signIn } from "./fixtures/login";

const dir = process.env.SHOTS_DIR;
test.skip(!dir, "only when SHOTS_DIR is set");

const MODES = [
  { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
  { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
] as const;

async function shoot(page: Page, name: string) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true, animations: "disabled" });
}

for (const mode of MODES) {
  test(`screens ${mode.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: mode.width, height: mode.height },
      deviceScaleFactor: mode.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((theme) => window.localStorage.setItem("tinoleaf.theme", theme), mode.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await shoot(page, `dang-nhap-${mode.name}`);
    await page.goto("/admin/forgot-password");
    await shoot(page, `quen-mat-khau-${mode.name}`);
    await page.goto(`/admin/reset-password?token=${"a".repeat(43)}&email=admin%40example.com`);
    await shoot(page, `dat-lai-mat-khau-${mode.name}`);
    await page.goto("/admin/login");
    await signIn(page, ADMIN);
    await shoot(page, `tong-quan-${mode.name}`);
    await page.goto("/admin/products");
    await shoot(page, `danh-sach-${mode.name}`);
    await page.getByRole("button", { name: /^Sửa Giá bán:/ }).first().click();
    await expect(page.getByRole("dialog", { name: /^Sửa Giá bán:/ })).toBeVisible();
    await shoot(page, `sua-trong-o-${mode.name}`);
    await page.keyboard.press("Escape");
    const rows = await page.request.get("/admin/_rows/products?q=banh+kem+dau", { headers: { Accept: "application/json" } });
    const key = String(((await rows.json()) as { data: { _key: string | number }[] }).data[0]?._key);
    await page.goto(`/admin/products/${key}/edit`);
    await shoot(page, `sua-${mode.name}`);
    await page.goto("/admin/shift-ops");
    await shoot(page, `trang-tuy-bien-${mode.name}`);
    await page.goto("/admin/orders");
    await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
    await shoot(page, `loi-tat-don-hang-${mode.name}`);
    await page.goto("/admin/orders?per_page=10");
    const summaryBar = page.getByTestId("selection-summary-bar");
    const pager = page.getByRole("navigation", { name: "Phân trang" });
    await expect(summaryBar).toBeVisible();
    await pager.scrollIntoViewIfNeeded();
    await shoot(page, `thanh-tong-don-hang-${mode.name}`);
    if (mode.width < 768) {
      await page.setViewportSize({ width: 1024, height: mode.height });
    }
    const orderChecks = page.getByRole("table", { name: "Danh sách đơn hàng" }).locator("tbody").getByRole("checkbox");
    await orderChecks.nth(0).click();
    await orderChecks.nth(1).click();
    if (mode.width < 768) {
      await page.setViewportSize({ width: mode.width, height: mode.height });
    }
    await expect(summaryBar).toHaveAttribute("data-summary-mode", "selected");
    await pager.scrollIntoViewIfNeeded();
    await shoot(page, `thanh-tong-da-chon-${mode.name}`);
    await page.goto("/admin/orders");
    await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tùy chỉnh bảng" })).toBeVisible();
    await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
    await expect(page.getByRole("dialog", { name: "Tùy chỉnh bảng" })).toBeVisible();
    await shoot(page, `tuy-chinh-bang-${mode.name}`);
    const sampleRules = encodeURIComponent(
      JSON.stringify({
        match: "all",
        rules: [
          { field: "total", op: "gte", value: 200000 },
          { field: "status", op: "eq", value: "new" },
        ],
      }),
    );
    await page.goto(`/admin/orders?rules=${sampleRules}`);
    await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
    await page.getByRole("combobox", { name: "Mốc nhanh Ngày đặt" }).selectOption("7d");
    await shoot(page, `loc-don-hang-${mode.name}`);
    await page.getByRole("button", { name: "Bộ lọc 2" }).click();
    await expect(page.getByRole("dialog", { name: "Bộ lọc" })).toBeVisible();
    await shoot(page, `loc-nang-cao-${mode.name}`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "+ Lưu lối tắt" }).click();
    const saveDialog = page.getByRole("dialog", { name: "Lưu lối tắt" });
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByLabel("Tên lối tắt").fill("Đơn chờ trên 200k");
    await shoot(page, `luu-loi-tat-${mode.name}`);
    if (mode.name === "1440-sang") {
      await page.keyboard.press("Escape");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.setViewportSize({ width: 1280, height: 800 });
      await shoot(page, "loc-don-hang-1280-sang");
      await page.goto("/admin/orders");
      await expect(page.getByRole("tab", { name: /^Chờ xử lý\s+\d/ })).toBeVisible();
      await shoot(page, "loi-tat-don-hang-1280-sang");
    }
    await context.close();
  });
}

test("appearance drawer and palette/font combinations", async ({ browser }) => {
  const drawerCases = [
    { name: "giao-dien-ngan-1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
    { name: "giao-dien-ngan-1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
    { name: "giao-dien-ngan-390-sang", width: 390, height: 844, scale: 2, theme: "light" },
  ] as const;

  for (const c of drawerCases) {
    const context = await browser.newContext({
      viewport: { width: c.width, height: c.height },
      deviceScaleFactor: c.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((theme) => window.localStorage.setItem("tinoleaf.theme", theme), c.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);
    await page.goto("/admin/orders");
    await expect(page.getByRole("table", { name: "Danh sách đơn hàng" })).toBeVisible();
    await page.getByRole("button", { name: /^Tài khoản/ }).click();
    await page.getByRole("menuitem", { name: "Giao diện", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Giao diện" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shoot(page, c.name);
    await context.close();
  }

  const orderCombos = [
    { slug: "leaf", appearance: { palette: "leaf" } },
    { slug: "ocean-nunito", appearance: { palette: "ocean", font: "nunito" } },
    { slug: "indigo", appearance: { palette: "indigo" } },
    { slug: "violet-plex-soft", appearance: { palette: "violet", font: "plex", corners: "soft" } },
    { slug: "lotus", appearance: { palette: "lotus" } },
    { slug: "amber", appearance: { palette: "amber" } },
    { slug: "teal", appearance: { palette: "teal" } },
    { slug: "slate-source", appearance: { palette: "slate", font: "source" } },
  ] as const;

  for (const theme of ["light", "dark"] as const) {
    const suffix = theme === "light" ? "1440-sang" : "1440-toi";
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((t) => window.localStorage.setItem("tinoleaf.theme", t), theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);
    for (const combo of orderCombos) {
      await page.evaluate(
        (pref) => window.localStorage.setItem("tinoleaf.appearance.admin", JSON.stringify(pref)),
        combo.appearance,
      );
      if (theme === "dark") {
        await page.goto("/admin");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await shoot(page, `giao-dien-tong-quan-${combo.slug}-${suffix}`);
      }
      await page.goto("/admin/orders");
      await expect(page.getByRole("table", { name: "Danh sách đơn hàng" })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await shoot(page, `giao-dien-${combo.slug}-${suffix}`);
    }
    await context.close();
  }
});

test("charts v1.19 donut, sparklines, table view, and palettes", async ({ browser }) => {
  const viewportCases = [
    { name: "1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
    { name: "1920-toi", width: 1920, height: 1080, scale: 1, theme: "dark" },
    { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
    { name: "1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
    { name: "390-sang", width: 390, height: 844, scale: 2, theme: "light" },
    { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
  ] as const;

  for (const c of viewportCases) {
    const context = await browser.newContext({
      viewport: { width: c.width, height: c.height },
      deviceScaleFactor: c.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((theme) => window.localStorage.setItem("tinoleaf.theme", theme), c.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);
    const donutCard = page.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" });
    await expect(donutCard.locator('[data-donut-center="true"]')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shoot(page, `bieu-do-tong-quan-${c.name}`);

    if (c.name === "1440-sang" || c.name === "1440-toi" || c.name === "390-sang") {
      await donutCard.getByRole("tab", { name: "Bảng số" }).click();
      await expect(donutCard.getByRole("table", { name: "Tỷ trọng đơn theo trạng thái" })).toBeVisible();
      if (c.name === "390-sang") {
        await donutCard.scrollIntoViewIfNeeded();
        await donutCard.screenshot({ path: `${dir}/bieu-do-bang-so-tron-390-sang.png`, animations: "disabled" });
      }
      const revenueCard = page.getByRole("region", { name: "Doanh thu theo ngày" });
      await revenueCard.getByRole("tab", { name: "Bảng số" }).click();
      await expect(revenueCard.getByRole("table", { name: "Doanh thu theo ngày" })).toBeVisible();
      await shoot(page, `bieu-do-bang-so-${c.name}`);
    }
    await context.close();
  }

  // Three required palettes (Xanh biển, Hồng sen, Cam) in light and dark at 1440px.
  for (const palette of ["ocean", "lotus", "amber"] as const) {
    for (const theme of ["light", "dark"] as const) {
      const suffix = theme === "light" ? "1440-sang" : "1440-toi";
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        locale: "vi-VN",
        timezoneId: "Asia/Ho_Chi_Minh",
      });
      await context.addInitScript(
        ({ t, p }) => {
          window.localStorage.setItem("tinoleaf.theme", t);
          window.localStorage.setItem("tinoleaf.appearance.admin", JSON.stringify({ palette: p }));
        },
        { t: theme, p: palette },
      );
      const page = await context.newPage();
      await page.goto("/admin/login");
      await signIn(page, ADMIN);
      await expect(page.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" }).locator('[data-donut-center="true"]')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await shoot(page, `bieu-do-mau-${palette}-${suffix}`);
      await context.close();
    }
  }
});

test("vietnam localization screens (1920, 1440, 390 light and dark)", async ({ browser }) => {
  const vnModes = [
    { name: "1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
    { name: "1920-toi", width: 1920, height: 1080, scale: 1, theme: "dark" },
    { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
    { name: "1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
    { name: "390-sang", width: 390, height: 844, scale: 2, theme: "light" },
    { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
  ] as const;

  for (const m of vnModes) {
    const context = await browser.newContext({
      viewport: { width: m.width, height: m.height },
      deviceScaleFactor: m.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((t) => window.localStorage.setItem("tinoleaf.theme", t), m.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);

    // 1. Customers table with masked phone & ID card + unmasked CSV export dropdown open
    await page.goto("/admin/customers");
    await expect(page.getByRole("table", { name: "Danh sách khách hàng" })).toBeVisible();
    await page.getByRole("button", { name: "Xuất CSV", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Xuất CSV (dữ liệu gốc)" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shoot(page, `khach-hang-vn-${m.name}`);

    // 2. Order View page with Vietnamese money in words & UTC+7 lunar date
    const orderRows = await page.request.get("/admin/_rows/orders?q=10482", {
      headers: { Accept: "application/json" },
    });
    const orderKey = String(((await orderRows.json()) as { data: { _key: string | number }[] }).data[0]?._key);
    await page.goto(`/admin/orders/${orderKey}`);
    await expect(page.getByText("Năm trăm mười lăm nghìn đồng")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shoot(page, `xem-don-hang-am-lich-${m.name}`);

    // 3. Order Edit page with MoneyInput words + DateTimePicker lunar calendar popup open
    await page.goto(`/admin/orders/${orderKey}/edit`);
    const placedInput = page.getByRole("textbox", { name: "Đặt lúc" });
    await expect(placedInput).toBeVisible();
    await placedInput.locator("xpath=..").locator('button[aria-haspopup="dialog"]').click();
    await expect(page.locator('[data-day-sub="true"]').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shoot(page, `lich-am-picker-${m.name}`);

    await context.close();
  }
});

test("list KPIs strip screens (1920, 1440, 390 light and dark)", async ({ browser }) => {
  const kpiModes = [
    { name: "1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
    { name: "1920-toi", width: 1920, height: 1080, scale: 1, theme: "dark" },
    { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
    { name: "1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
    { name: "390-sang", width: 390, height: 844, scale: 2, theme: "light" },
    { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
  ] as const;

  for (const m of kpiModes) {
    const context = await browser.newContext({
      viewport: { width: m.width, height: m.height },
      deviceScaleFactor: m.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((t) => window.localStorage.setItem("tinoleaf.theme", t), m.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);

    // 1. Orders list default state: KpiStrip ready + detail chart collapsed
    await page.goto("/admin/orders");
    const strip = page.getByRole("region", { name: "Chỉ số vận hành" });
    await expect(strip).toBeVisible();
    await expect(strip.getByRole("button", { name: /Chờ xử lý/ })).toContainText(/\d+/);
    await page.evaluate(() => document.fonts.ready);
    const overflowClosed = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflowClosed).toBeLessThanOrEqual(0);
    await shoot(page, `dai-so-don-hang-${m.name}`);

    // 2. Active KPI tile + expanded detail chart
    await strip.getByRole("button", { name: /Chờ xử lý/ }).click();
    await expect(strip.getByRole("button", { name: /Chờ xử lý/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Xem biểu đồ chi tiết" }).click();
    await expect(page.getByText("Xu hướng đơn hàng 14 ngày")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const overflowOpen = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflowOpen).toBeLessThanOrEqual(0);
    await shoot(page, `dai-so-don-hang-mo-bieu-do-${m.name}`);

    await context.close();
  }
});

test("quick-view drawer v1.20 (1920, 1440, 390 light and dark)", async ({ browser }) => {
  const modes = [
    { name: "1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
    { name: "1920-toi", width: 1920, height: 1080, scale: 1, theme: "dark" },
    { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
    { name: "1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
    { name: "390-sang", width: 390, height: 844, scale: 2, theme: "light" },
    { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
  ] as const;

  for (const m of modes) {
    const context = await browser.newContext({
      viewport: { width: m.width, height: m.height },
      deviceScaleFactor: m.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((t) => window.localStorage.setItem("tinoleaf.theme", t), m.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);

    await page.goto("/admin/customers");
    const quickBtn = page.getByRole("button", { name: /^Xem nhanh:/ }).first();
    await expect(quickBtn).toBeVisible();
    await quickBtn.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(/0\d{9}/);
    await page.evaluate(() => document.fonts.ready);
    await shoot(page, `xem-nhanh-khach-hang-${m.name}`);

    await context.close();
  }
});

test("form upgrades v1.20: create-another, ChoiceButtons, counters, constraints, floating SaveBar, and leave dialog", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const formModes = [
    { name: "1920-sang", width: 1920, height: 1080, scale: 1, theme: "light" },
    { name: "1920-toi", width: 1920, height: 1080, scale: 1, theme: "dark" },
    { name: "1440-sang", width: 1440, height: 900, scale: 1, theme: "light" },
    { name: "1440-toi", width: 1440, height: 900, scale: 1, theme: "dark" },
    { name: "390-sang", width: 390, height: 844, scale: 2, theme: "light" },
    { name: "390-toi", width: 390, height: 844, scale: 2, theme: "dark" },
  ] as const;

  for (const m of formModes) {
    const context = await browser.newContext({
      viewport: { width: m.width, height: m.height },
      deviceScaleFactor: m.scale,
      locale: "vi-VN",
      timezoneId: "Asia/Ho_Chi_Minh",
    });
    await context.addInitScript((t) => window.localStorage.setItem("tinoleaf.theme", t), m.theme);
    const page = await context.newPage();
    await page.goto("/admin/login");
    await signIn(page, ADMIN);

    // 1. Product Create: character counter (30 / 120), FileUpload constraints summary, and "Lưu và tạo tiếp" button.
    await page.goto("/admin/products/create");
    const nameInput = page.getByRole("textbox", { name: "Tên" });
    await expect(nameInput).toBeVisible();
    await nameInput.fill("Bánh mousse chanh dây đặc biệt");
    await expect(page.getByText("30 / 120")).toBeVisible();
    await expect(page.getByText("Định dạng: JPG, PNG, WebP, GIF · Tối đa 1 MB")).toBeVisible();
    await expect(page.getByRole("button", { name: "Lưu và tạo tiếp" })).toBeVisible();
    if (m.height <= 900) {
      await expect(page.locator('[data-save-bar="floating"]')).toBeInViewport({ ratio: 1 });
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${dir}/bieu-mau-tao-tiep-${m.name}.png`, animations: "disabled" });

    // 2. Unsaved leave confirmation dialog (1440 light/dark and 390 light/dark).
    if (m.name === "1440-sang" || m.name === "1440-toi" || m.name === "390-sang" || m.name === "390-toi") {
      await page.getByRole("button", { name: "Hủy" }).first().click();
      await expect(page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" })).toBeVisible();
      await page.screenshot({ path: `${dir}/bieu-mau-roi-trang-${m.name}.png`, animations: "disabled" });
      await page.getByRole("button", { name: "Ở lại tiếp tục sửa" }).click();
    }

    // 3. Product Edit Tab 2: ChoiceButtons ("Kiểu hiển thị") + sticky floating SaveBar in viewport.
    const prodRows = await page.request.get("/admin/_rows/products?q=BK-0142", {
      headers: { Accept: "application/json" },
    });
    const prodKey = String(((await prodRows.json()) as { data: { _key: string | number }[] }).data[0]?._key);
    await page.goto(`/admin/products/${prodKey}/edit`);
    await expect(page.getByRole("textbox", { name: "Tên" })).toHaveValue("Bánh kem dâu 20 cm");
    await page.getByRole("textbox", { name: "Tên" }).fill("Bánh kem dâu tươi 20 cm");
    await page.getByRole("tab", { name: /Mô tả & Tuỳ chọn/ }).click();
    const addGroupBtn = page.getByRole("button", { name: "Thêm nhóm lựa chọn" });
    await expect(addGroupBtn).toBeVisible();
    await addGroupBtn.click();
    await addGroupBtn.click();
    await addGroupBtn.click();
    const unlockedChoiceGroup = page.locator('[role="radiogroup"]:not([aria-disabled="true"])').first();
    await expect(unlockedChoiceGroup).toBeVisible();
    await unlockedChoiceGroup.getByRole("radio", { name: "Ô màu" }).click();
    await unlockedChoiceGroup.evaluate((choice) => {
      let cur = choice.parentElement;
      while (cur && cur !== document.body) {
        const oy = window.getComputedStyle(cur).overflowY;
        if (oy === "auto" || oy === "scroll") {
          const scrollerRect = cur.getBoundingClientRect();
          const choiceRect = choice.getBoundingClientRect();
          cur.scrollTop = Math.max(0, cur.scrollTop + (choiceRect.top - scrollerRect.top) - 160);
          break;
        }
        cur = cur.parentElement;
      }
    });
    await expect(unlockedChoiceGroup).toBeInViewport({ ratio: 1 });
    await expect(page.locator('[data-save-bar="floating"]')).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => document.fonts.ready);
    const overflowEdit = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflowEdit).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: `${dir}/bieu-mau-nut-chon-thanh-noi-${m.name}.png`,
      animations: "disabled",
    });

    await context.close();
  }
});

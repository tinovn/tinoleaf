// End-to-end verification of schema v1.19 chart & KPI features against the live Shop server
// (Rust, Go, and PHP): DonutChart, Kpi.sparkline, "Biểu đồ | Bảng số" toggle with period/compare
// sync, client-side CSV download with UTF-8 BOM, palette contrast (ocean, lotus, amber), and 390px layout.
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE, clickAccountTheme } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

test("renders KPI sparklines and DonutChart side-by-side with keyboard navigation and passes axe", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const main = page.getByRole("main");
  const sparklines = main.locator('[data-kpi-sparkline="true"] svg polyline');
  await expect(sparklines).toHaveCount(2);

  const revenueCard = main.getByRole("region", { name: "Doanh thu theo ngày" });
  const donutCard = main.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(revenueCard).toBeVisible();
  await expect(donutCard).toBeVisible();

  const donutRing = donutCard.getByRole("group", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(donutRing).toBeVisible();
  await expect(donutCard.locator('[data-donut-center="true"]')).toContainText("Tổng cộng");
  await expect(donutCard.locator('[data-donut-pct="true"]')).toHaveCount(5);

  // Side-by-side layout on 1440px (revenue-chart main + orders-by-status side) and stretched bar chart fills card.
  const revenueFigure = revenueCard.locator("figure").first();
  const revenuePlot = revenueCard.getByRole("group", { name: "Doanh thu theo ngày" });
  await expect(revenuePlot).toBeVisible();

  let initialCardHeight = 0;
  await expect
    .poll(async () => {
      const revBox = await revenueCard.boundingBox();
      const donutBox = await donutCard.boundingBox();
      const figBox = await revenueFigure.boundingBox();
      const plotBox = await revenuePlot.boundingBox();
      if (!revBox || !donutBox || !figBox || !plotBox) return "not laid out";
      const sameRow = Math.abs(revBox.y - donutBox.y) <= 2 && donutBox.x > revBox.x;
      const bottomGap = revBox.y + revBox.height - (figBox.y + figBox.height);
      const fillsCard = plotBox.height > 180 && bottomGap >= 0 && bottomGap < 40;
      initialCardHeight = revBox.height;
      return sameRow && fillsCard ? "filled" : JSON.stringify({ revBox, donutBox, figBox, plotBox, bottomGap });
    })
    .toBe("filled");

  // Switching Bảng số -> Biểu đồ returns the bar chart card to its original height without a resize loop.
  await revenueCard.getByRole("tab", { name: "Bảng số" }).click();
  await expect(revenueCard.getByRole("table", { name: "Doanh thu theo ngày" })).toBeVisible();
  await revenueCard.getByRole("tab", { name: "Biểu đồ" }).click();
  await expect(revenuePlot).toBeVisible();
  await expect
    .poll(async () => {
      const revBox = await revenueCard.boundingBox();
      const figBox = await revenueFigure.boundingBox();
      if (!revBox || !figBox) return "not laid out";
      const bottomGap = revBox.y + revBox.height - (figBox.y + figBox.height);
      const heightRestored = Math.abs(revBox.height - initialCardHeight) <= 2;
      return heightRestored && bottomGap >= 0 && bottomGap < 40
        ? "restored"
        : JSON.stringify({ initialCardHeight, revHeight: revBox.height, bottomGap });
    })
    .toBe("restored");

  // Keyboard navigation updates the center status readout.
  await donutRing.focus();
  await page.keyboard.press("ArrowRight");
  await expect(donutCard.getByRole("status")).toContainText("Đã thanh toán");
  await expect(donutCard.getByRole("status")).toContainText("%");
  await page.keyboard.press("ArrowRight");
  await expect(donutCard.getByRole("status")).toContainText("Đang giao");
  await page.keyboard.press("Escape");
  await expect(donutCard.locator('[data-donut-center="true"]')).toContainText("Tổng cộng");

  await expectNoViolations(page, "bieu-do v1.19 sang");
  await clickAccountTheme(page, "Chuyển sang giao diện tối");
  await expectNoViolations(page, "bieu-do v1.19 toi");
});

test("switches to Bảng số without refetching, stays in table across period/compare changes, and downloads CSV", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let donutRequests = 0;
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.endsWith("/_widgets/orders-by-status")) {
      donutRequests += 1;
    }
  });

  await page.goto("/admin");
  const main = page.getByRole("main");
  const donutCard = main.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(donutCard.locator('[data-donut-center="true"]')).toBeVisible();
  const initialCount = donutRequests;

  // Toggle Donut to "Bảng số" -> accessible table with Mục, Số đơn, Tỷ trọng, zero extra API calls.
  await donutCard.getByRole("tab", { name: "Bảng số" }).click();
  const donutTable = donutCard.getByRole("table", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(donutTable).toBeVisible();
  await expect(donutTable.getByRole("columnheader", { name: "Mục" })).toBeVisible();
  await expect(donutTable.getByRole("columnheader", { name: "Số đơn" })).toBeVisible();
  await expect(donutTable.getByRole("columnheader", { name: "Tỷ trọng" })).toBeVisible();
  await expect(donutTable.locator("tbody tr")).toHaveCount(5);
  expect(donutRequests).toBe(initialCount);

  // Switch page period 30d -> 7d while staying in "Bảng số": refetches data and keeps table view active.
  const periodTabs = main.getByRole("tablist", { name: "Kỳ thống kê" });
  const donut7dResp = page.waitForResponse(
    (res) =>
      res.ok() &&
      new URL(res.url()).pathname.endsWith("/_widgets/orders-by-status") &&
      new URL(res.url()).searchParams.get("period") === "7d",
  );
  const stats7dResp = page.waitForResponse(
    (res) =>
      res.ok() &&
      new URL(res.url()).pathname.endsWith("/_widgets/so-lieu") &&
      new URL(res.url()).searchParams.get("period") === "7d",
  );
  await periodTabs.getByRole("tab", { name: "7 ngày" }).click();
  await donut7dResp;
  const stats7dJson = (await (await stats7dResp).json()) as { stats: Array<{ label: string; sparkline?: number[] }> };
  expect(stats7dJson.stats[0]?.sparkline).toHaveLength(7);
  expect(stats7dJson.stats[1]?.sparkline).toBeUndefined();
  expect(stats7dJson.stats[2]?.sparkline?.length).toBeGreaterThanOrEqual(2);
  await expect(donutTable).toBeVisible();

  // Toggle "So với kỳ trước" while still in "Bảng số" -> keeps working smoothly.
  const compareSwitch = main.getByRole("switch", { name: "So với kỳ trước" });
  await compareSwitch.click();
  await expect(page).toHaveURL(/compare=0/);
  await expect(donutTable).toBeVisible();

  // Download CSV from Donut card and verify UTF-8 BOM + contents match displayed rows.
  const downloadPromise = page.waitForEvent("download");
  await donutCard.getByRole("button", { name: "Tải CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("orders-by-status-7d.csv");
  const filePath = await download.path();
  expect(filePath).not.toBeNull();
  const raw = await readFile(filePath!);
  expect(Array.from(raw.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  const text = raw.subarray(3).toString("utf8");
  expect(text).toContain("Mục,Số đơn,Tỷ trọng");
  expect(text).toContain("Đã thanh toán,");
  expect(text).toContain("Hoàn tiền,");

  // Reloading resets local view mode back to "Biểu đồ" (not persisted to server).
  await page.reload();
  await expect(donutCard.getByRole("tab", { name: "Biểu đồ" })).toHaveAttribute("aria-selected", "true");
  await expect(donutCard.locator('[data-donut-center="true"]')).toBeVisible();
});

test("keeps Donut slices visually distinct across ocean, lotus, and amber palettes and overflow-free at 390px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  for (const palette of ["ocean", "lotus", "amber"] as const) {
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate(
        ({ p, t }) => {
          window.localStorage.setItem("tinoleaf.theme", t);
          window.localStorage.setItem("tinoleaf.appearance.admin", JSON.stringify({ palette: p }));
        },
        { p: palette, t: theme },
      );
      await page.reload();
      const donutCard = page.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" });
      await expect(donutCard.locator("[data-donut-slice]").first()).toBeVisible();

      const colors = await donutCard.evaluate((el) => {
        const panelBg = getComputedStyle(el.querySelector("section") ?? el).backgroundColor;
        const slices = Array.from(el.querySelectorAll("[data-donut-slice]")).map(
          (node) => getComputedStyle(node).stroke,
        );
        return { panelBg, slices };
      });
      expect(colors.slices.length).toBeGreaterThanOrEqual(2);
      for (const stroke of colors.slices) {
        expect(stroke, `${palette}/${theme} slice must differ from panel background`).not.toBe(colors.panelBg);
      }
      for (let i = 0; i + 1 < colors.slices.length; i++) {
        expect(colors.slices[i], `${palette}/${theme} adjacent slices must differ`).not.toBe(colors.slices[i + 1]);
      }
    }
  }

  // Mobile 390px: zero horizontal overflow in both chart and table modes.
  await page.evaluate(() => {
    window.localStorage.setItem("tinoleaf.theme", "light");
    window.localStorage.removeItem("tinoleaf.appearance.admin");
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const donutCard = page.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(donutCard.locator('[data-donut-center="true"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await donutCard.getByRole("tab", { name: "Bảng số" }).click();
  const mobileDonutTable = donutCard.getByRole("table", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(mobileDonutTable).toBeVisible();
  await expect(mobileDonutTable.locator("thead")).toBeHidden();
  const firstMobileRow = mobileDonutTable.locator("tbody tr").first();
  await expect(firstMobileRow.getByText("Số đơn", { exact: true })).toBeVisible();
  await expect(firstMobileRow.getByText("Tỷ trọng", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

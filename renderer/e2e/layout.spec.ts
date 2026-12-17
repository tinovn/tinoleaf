// Layout rules checked on the real page: full-width content and equal-height form columns at 1920, the full-width
// revenue chart above the equal-height paired latest/pending order tables at 1440 without page overflow, and
// single-column forms / readable filters at 390.
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

test("at 1440 the revenue chart fills the grid width and paired order tables span the row below at equal height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  const chart = page.getByRole("region", { name: "Doanh thu theo ngày" });
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  const pending = page.getByRole("region", { name: "Đơn chờ xử lý" });
  const latestTable = latest.getByRole("table", { name: "Đơn mới nhất" });
  const pendingTable = pending.getByRole("table", { name: "Đơn chờ xử lý" });
  await expect(chart.getByRole("group", { name: "Doanh thu theo ngày" })).toBeVisible();
  await expect(latestTable).toBeVisible();
  await expect(pendingTable).toBeVisible();
  await expect(latestTable).not.toHaveAttribute("aria-busy", "true");
  await expect(pendingTable).not.toHaveAttribute("aria-busy", "true");

  const grid = await latest.locator("..").boundingBox();
  const chartBox = await chart.boundingBox();
  const latestBox = await latest.boundingBox();
  const pendingBox = await pending.boundingBox();
  expect(grid).toBeTruthy();
  expect(chartBox).toBeTruthy();
  expect(latestBox).toBeTruthy();
  expect(pendingBox).toBeTruthy();

  expect(chartBox!.width).toBeCloseTo(grid!.width, 0);
  expect(latestBox!.y).toBeGreaterThan(chartBox!.y + chartBox!.height - 1);
  expect(Math.abs(latestBox!.y - pendingBox!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(latestBox!.height - pendingBox!.height)).toBeLessThanOrEqual(1);
  expect(pendingBox!.x).toBeGreaterThan(latestBox!.x);
  expect(latestBox!.width).toBeGreaterThan(pendingBox!.width);
  expect(pendingBox!.x + pendingBox!.width - latestBox!.x).toBeCloseTo(grid!.width, 0);

  for (const region of [chart, latest, pending]) {
    const regionOverflow = await region.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(regionOverflow).toBeLessThanOrEqual(0);
  }
  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(pageOverflow).toBeLessThanOrEqual(0);
});

test("at 1920 a single-section form fills the content width in two columns and has no overflow", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/admin/customers/create");
  const form = page.getByRole("form");
  const name = page.getByRole("textbox", { name: "Tên" });
  const email = page.getByRole("textbox", { name: "Email" });
  await expect(name).toBeVisible();
  await expect(email).toBeVisible();

  const card = form.locator("section").first();
  const formBox = await form.boundingBox();
  const cardBox = await card.boundingBox();
  expect(cardBox?.width ?? 0).toBeGreaterThan(1400);
  expect(cardBox?.width).toBeCloseTo(formBox?.width ?? 0, 0);

  const nameBox = await name.boundingBox();
  const emailBox = await email.boundingBox();
  expect(Math.abs((nameBox?.y ?? 0) - (emailBox?.y ?? 0))).toBeLessThanOrEqual(4);
  expect((emailBox?.x ?? 0) - (nameBox?.x ?? 0)).toBeGreaterThan(200);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("at 1920 a split form aligns both cards to equal height across the full width", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/admin/orders/create");
  const form = page.getByRole("form");
  await expect(page.getByRole("textbox", { name: "Mã đơn" })).toBeVisible();
  const cards = form.locator("section");
  await expect(cards).toHaveCount(2);
  const left = await cards.nth(0).boundingBox();
  const right = await cards.nth(1).boundingBox();
  expect(left).toBeTruthy();
  expect(right).toBeTruthy();
  expect(Math.abs(left!.y - right!.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(left!.height - right!.height)).toBeLessThanOrEqual(2);
  expect(right!.x + right!.width - left!.x).toBeGreaterThan(1400);
});

test("at 390 the product create form stacks to one column without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/products/create");
  const name = page.getByRole("textbox", { name: "Tên" });
  const sku = page.getByRole("textbox", { name: "SKU" });
  await expect(name).toBeVisible();
  const nameBox = await name.boundingBox();
  const skuBox = await sku.boundingBox();
  expect((skuBox?.y ?? 0) - (nameBox?.y ?? 0)).toBeGreaterThan(40);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("at 1440 product and order tables fit inside their containers without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/admin/products", "/admin/orders"]) {
    await page.goto(path);
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    await expect(table).not.toHaveAttribute("aria-busy", "true");
    const overflow = await table.evaluate((el) => {
      const box = el.parentElement;
      return box ? box.scrollWidth - box.clientWidth : 0;
    });
    expect(overflow, `${path} table fits without horizontal scroll at 1440`).toBeLessThanOrEqual(0);
  }
});

/** For each drop-down of the filter row: room for text inside it, and the width its chosen text needs. */
async function dropDownText(page: Page) {
  return page.getByRole("group", { name: /^Bộ lọc/ }).locator("select").evaluateAll((selects) =>
    (selects as HTMLSelectElement[]).map((select) => {
      const style = getComputedStyle(select);
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
      probe.style.font = style.font;
      probe.style.letterSpacing = style.letterSpacing;
      probe.textContent = select.selectedOptions[0]?.textContent ?? "";
      document.body.append(probe);
      const need = probe.scrollWidth;
      probe.remove();
      const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { label: select.getAttribute("aria-label"), text: probe.textContent, need, room, width: select.clientWidth };
    }),
  );
}

for (const theme of ["light", "dark"] as const) {
  test(`at 390 (${theme}) no drop-down of the product filters cuts its text, each at least 160 px`, async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem("tinoleaf.theme", value), theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/products");
    await expect(page.getByRole("searchbox")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const boxes = await dropDownText(page);
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const box of boxes) {
      expect(box.need, `${box.label}: "${box.text}" fits`).toBeLessThanOrEqual(box.room);
      expect(box.width, `${box.label} is at least 160 px`).toBeGreaterThanOrEqual(160);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

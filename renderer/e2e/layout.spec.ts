// Layout rules checked on the real page: full-width content and equal-height form columns at 1920, the revenue and
// status charts sharing one full row above the latest orders, without horizontal table scroll, at 1440, and single-column forms / readable filters at 390.
import { expect, test, type Locator } from "@playwright/test";
import { expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

test("at 1440 the two charts share a full row above the latest orders, without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  const chart = page.getByRole("region", { name: "Doanh thu theo ngày" });
  await expect(latest.getByRole("table")).toBeVisible();
  const ring = page.getByRole("region", { name: "Tỷ trọng đơn theo trạng thái" });
  await expect(chart).toBeVisible();
  await expect(ring).toBeVisible();
  const grid = await latest.locator("..").boundingBox();
  const table = await latest.boundingBox();
  const main = await chart.boundingBox();
  const side = await ring.boundingBox();
  expect(table?.width).toBeCloseTo(grid?.width ?? 0, 0);
  // Side by side from edge to edge of the grid, same top and same height.
  expect(main?.x).toBeCloseTo(grid?.x ?? -1, 0);
  expect((side?.x ?? 0) + (side?.width ?? 0)).toBeCloseTo((grid?.x ?? 0) + (grid?.width ?? 0), 0);
  expect(side?.x ?? 0).toBeGreaterThan((main?.x ?? 0) + (main?.width ?? 0));
  expect(side?.y).toBeCloseTo(main?.y ?? -1, 0);
  expect(side?.height).toBeCloseTo(main?.height ?? -1, 0);
  expect(table?.y ?? 0).toBeGreaterThan((main?.y ?? 0) + (main?.height ?? 0) - 1);
  // Any scroll box inside the widget counts, not only the widget itself.
  const overflow = await latest.evaluate((el) =>
    Math.max(...[el, ...el.querySelectorAll("*")].map((node) => node.scrollWidth - node.clientWidth)),
  );
  expect(overflow).toBeLessThanOrEqual(0);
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

/** For each drop-down inside the filter sheet: room for text inside it, and the width its chosen text needs. */
async function dropDownText(container: Locator) {
  return container.locator("select").evaluateAll((selects) =>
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
      const label = select.labels?.[0]?.textContent?.trim() ?? select.getAttribute("aria-label");
      return { label, text: probe.textContent, need, room, width: select.clientWidth };
    }),
  );
}

for (const theme of ["light", "dark"] as const) {
  test(`at 390 (${theme}) no drop-down of the product filters cuts its text, each at least 160 px`, async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem("tinoleaf.theme", value), theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/products");
    await expect(page.getByRole("searchbox")).toBeVisible();
    await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Bộ lọc" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(sheet.getByRole("combobox", { name: "Danh mục" })).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    const boxes = await dropDownText(sheet);
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const box of boxes) {
      expect(box.need, `${box.label}: "${box.text}" fits`).toBeLessThanOrEqual(box.room);
      expect(box.width, `${box.label} is at least 160 px`).toBeGreaterThanOrEqual(160);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("at 1440 and 1920 a 160-character column description truncates inside its cell without horizontal scroll", async ({
  page,
}) => {
  const longEmail = `${"m".repeat(148)}@example.com`;
  expect(longEmail).toHaveLength(160);

  await page.route(
    (url) => url.pathname.endsWith("/_rows/customers"),
    async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      const body = (await response.json()) as { data?: Array<Record<string, unknown>> };
      if (body.data?.[0]) {
        body.data[0].email = longEmail;
      }
      await route.fulfill({ response, json: body });
    },
  );

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/admin/customers");
    const table = page.getByRole("table", { name: "Danh sách khách hàng" });
    await expect(table).toBeVisible();
    await expect(table).not.toHaveAttribute("aria-busy", "true");

    const desc = table.locator(`tbody tr:first-child [title="${longEmail}"]`);
    await expect(desc).toBeVisible();
    await expect(desc).toHaveAttribute("title", longEmail);
    await expect(desc).toHaveText(longEmail);
    await page.evaluate(() => document.fonts.ready);

    // Every box inside the table card must fit without horizontal scroll, excluding intentionally
    // ellipsis-clipped text spans and visually hidden screen-reader labels.
    const tableCard = table.locator("xpath=ancestor::section[1]");
    const tableOverflow = await tableCard.evaluate((card) => {
      let max = 0;
      for (const node of [card, ...card.querySelectorAll("*")]) {
        const style = getComputedStyle(node);
        if (style.overflowX === "hidden" && (style.textOverflow === "ellipsis" || node.classList.contains("sr-only"))) {
          continue;
        }
        max = Math.max(max, node.scrollWidth - node.clientWidth);
      }
      return max;
    });
    expect(tableOverflow, `customer table fits without horizontal scroll at ${viewport.width}`).toBeLessThanOrEqual(0);

    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(pageOverflow, `customer list page has no horizontal overflow at ${viewport.width}`).toBeLessThanOrEqual(0);

    const cell = desc.locator("xpath=ancestor::td[1]");
    const [descBox, cellBox] = await Promise.all([desc.boundingBox(), cell.boundingBox()]);
    expect(descBox, `description box at ${viewport.width}`).toBeTruthy();
    expect(cellBox, `cell box at ${viewport.width}`).toBeTruthy();
    expect(descBox!.width, `description has positive width at ${viewport.width}`).toBeGreaterThan(0);
    expect(descBox!.width, `description width stays inside cell at ${viewport.width}`).toBeLessThanOrEqual(
      cellBox!.width,
    );
    expect(
      descBox!.x + descBox!.width,
      `description right edge stays inside cell at ${viewport.width}`,
    ).toBeLessThanOrEqual(cellBox!.x + cellBox!.width + 0.5);
    const truncated = await desc.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(truncated, `160-character email truncates inside cell at ${viewport.width}`).toBe(true);

    if (viewport.width === 1440) {
      await expectNoViolations(page, "danh sách khách hàng mô tả dài 1440");
    }
  }
});
